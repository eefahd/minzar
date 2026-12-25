//! C2PA / Content Credentials provenance.
//!
//! Reads the embedded manifest store, verifies the signature and the hard
//! binding to the asset bytes, and summarises the provenance chain.
//!
//! **Strictly offline.** The `c2pa` dependency is built with
//! `default-features = false` and without any HTTP feature, so no manifest
//! fetch, OCSP check or trust-list download can happen — the guarantee is
//! enforced by the feature flags rather than by convention. The consequence is
//! that we can establish a signature is cryptographically sound, but not that
//! its signer is anyone worth believing. Those are different claims and the
//! report keeps them apart.

use crate::error::AppResult;
use c2pa::{Context, Manifest, Reader, ValidationState};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;

#[derive(Serialize, Debug, Clone)]
pub struct C2paReport {
    pub present: bool,
    /// "embedded" | "remote" | "none"
    pub source: String,
    /// Set when the asset points at a manifest we deliberately did not fetch.
    pub remote_url: Option<String>,
    /// The SDK's verdict: "Trusted" | "Valid" | "Invalid".
    pub state: Option<String>,
    /// Short verdict for the panel header.
    pub headline: String,
    /// What that verdict does and does not establish.
    pub detail: String,
    pub active: Option<ManifestSummary>,
    pub manifests: Vec<ManifestSummary>,
    pub failures: Vec<StatusItem>,
    /// Codes that the SDK reports as failures but which are the *expected*
    /// consequence of running without a trust list. Separated so the panel does
    /// not present a normal offline result as if something were wrong.
    pub expected_offline: Vec<StatusItem>,
    pub informational: Vec<StatusItem>,
    /// Full manifest store as JSON, for the collapsible raw view.
    pub raw_json: Option<String>,
}

impl C2paReport {
    fn absent() -> Self {
        Self {
            present: false,
            source: "none".into(),
            remote_url: None,
            state: None,
            headline: "No Content Credentials".into(),
            detail: "This file carries no C2PA manifest. That is normal for most images \
                     and is not evidence of tampering."
                .into(),
            active: None,
            manifests: Vec::new(),
            failures: Vec::new(),
            expected_offline: Vec::new(),
            informational: Vec::new(),
            raw_json: None,
        }
    }
}

#[derive(Serialize, Debug, Clone)]
pub struct ManifestSummary {
    pub label: Option<String>,
    pub title: Option<String>,
    pub format: Option<String>,
    pub claim_generator: Option<String>,
    pub claim_version: Option<u8>,
    pub is_active: bool,
    pub signature: Option<SignatureSummary>,
    pub actions: Vec<ActionItem>,
    pub ingredients: Vec<IngredientSummary>,
    pub assertion_labels: Vec<String>,
    /// True when an action declares the asset as algorithmically generated.
    pub ai_generated: bool,
}

#[derive(Serialize, Debug, Clone)]
pub struct SignatureSummary {
    pub issuer: Option<String>,
    pub common_name: Option<String>,
    pub alg: Option<String>,
    pub cert_serial: Option<String>,
    pub time: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct ActionItem {
    /// Raw action label, e.g. "c2pa.created".
    pub action: String,
    /// Plain-English rendering of that label.
    pub label: String,
    pub software_agent: Option<String>,
    pub when: Option<String>,
    pub digital_source_type: Option<String>,
    /// Plain-English rendering of the digital source type, when present.
    pub source_label: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct IngredientSummary {
    pub title: Option<String>,
    pub format: Option<String>,
    pub relationship: String,
    pub document_id: Option<String>,
    pub validation_state: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct StatusItem {
    pub code: String,
    pub explanation: Option<String>,
    pub url: Option<String>,
    /// Our own reading of what the code means for someone examining the file.
    pub meaning: String,
}

/// Read and validate Content Credentials.
///
/// A missing manifest is a normal result, not an error — only a manifest that
/// exists and cannot be parsed is reported as a failure.
pub fn read(path: &Path) -> AppResult<C2paReport> {
    // An explicit Context rather than the deprecated `Reader::from_file`, which
    // relies on thread-local settings. Tauri dispatches commands across a
    // thread pool, so thread-local configuration is not something to depend on.
    let reader = match Reader::from_context(Context::new()).with_file(path) {
        Ok(r) => r,
        Err(e) => return Ok(interpret_read_error(path, e)),
    };

    let state = reader.validation_state();
    let embedded = reader.is_embedded();
    let remote_url = reader.remote_url().map(str::to_string);

    let manifests: Vec<ManifestSummary> = {
        let active_label = reader.active_label();
        reader
            .iter_manifests()
            .map(|m| summarise(m, active_label == m.label()))
            .collect()
    };
    let active = manifests.iter().find(|m| m.is_active).cloned();

    let (failures, expected_offline, informational) = collect_statuses(&reader);
    let (headline, detail) = verdict(state, &failures, embedded, remote_url.as_deref());

    Ok(C2paReport {
        present: true,
        source: if embedded { "embedded".into() } else { "remote".into() },
        remote_url,
        state: Some(format!("{:?}", state)),
        headline,
        detail,
        active,
        manifests,
        failures,
        expected_offline,
        informational,
        raw_json: Some(reader.json()),
    })
}

/// A read failure has two very different causes, and conflating them would
/// mislead: no manifest at all, versus a manifest that is present but broken.
fn interpret_read_error(path: &Path, e: c2pa::Error) -> C2paReport {
    let msg = e.to_string();

    // Being told to fetch a remote manifest is the SDK working correctly under
    // our offline build, not a damaged file. It hands us the URL, so use it.
    if let c2pa::Error::RemoteManifestUrl(url) = &e {
        return remote_report(url.clone());
    }

    let looks_absent = matches!(
        e,
        c2pa::Error::JumbfNotFound | c2pa::Error::UnsupportedType
    );
    if looks_absent {
        // Some assets carry only an XMP provenance link with no C2PA box at all.
        if let Some(url) = remote_reference(path) {
            return remote_report(url);
        }
        return C2paReport::absent();
    }

    C2paReport {
        present: true,
        source: "embedded".into(),
        remote_url: None,
        state: Some("Invalid".into()),
        headline: "Credential present but unreadable".into(),
        detail: format!(
            "A C2PA structure was found but could not be parsed: {}. A malformed manifest \
             is itself worth noting — it can indicate truncation or deliberate damage.",
            msg
        ),
        active: None,
        manifests: Vec::new(),
        failures: Vec::new(),
        expected_offline: Vec::new(),
        informational: Vec::new(),
        raw_json: None,
    }
}

fn remote_report(url: String) -> C2paReport {
    C2paReport {
        present: true,
        source: "remote".into(),
        remote_url: Some(url),
        state: None,
        headline: "Credential stored remotely — not fetched".into(),
        detail: "This file's manifest is hosted elsewhere rather than embedded. Minzar \
                 is offline by design and did not request it, so nothing here has been \
                 verified — this is not a sign of a problem with the file."
            .into(),
        active: None,
        manifests: Vec::new(),
        failures: Vec::new(),
        expected_offline: Vec::new(),
        informational: Vec::new(),
        raw_json: None,
    }
}

/// Look for an XMP `dcterms:provenance` link, which is how an asset points at a
/// manifest that lives elsewhere. Read as raw bytes so no decoder is needed.
fn remote_reference(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    let needle = b"dcterms:provenance=\"";
    let start = bytes
        .windows(needle.len())
        .position(|w| w == needle)?
        + needle.len();
    let rest = &bytes[start..];
    let end = rest.iter().position(|&b| b == b'"')?;
    let url = String::from_utf8_lossy(&rest[..end]).to_string();
    (url.starts_with("http")).then_some(url)
}

fn summarise(m: &Manifest, is_active: bool) -> ManifestSummary {
    let signature = m.signature_info().map(|s| SignatureSummary {
        issuer: s.issuer.clone(),
        common_name: s.common_name.clone(),
        alg: s.alg.map(|a| a.to_string()),
        cert_serial: s.cert_serial_number.clone(),
        time: s.time.clone(),
    });

    let actions = extract_actions(m);
    let ai_generated = actions.iter().any(|a| {
        a.digital_source_type
            .as_deref()
            .is_some_and(|d| d.contains("trainedAlgorithmicMedia") || d.contains("compositeSynthetic"))
    });

    let ingredients = m
        .ingredients()
        .iter()
        .map(|i| IngredientSummary {
            title: i.title().map(str::to_string),
            format: i.format().map(str::to_string),
            relationship: format!("{:?}", i.relationship()),
            document_id: i.document_id().map(str::to_string),
            validation_state: i
                .validation_results()
                .map(|r| format!("{:?}", r.validation_state())),
        })
        .collect();

    ManifestSummary {
        label: m.label().map(str::to_string),
        title: m.title().map(str::to_string),
        format: m.format().map(str::to_string),
        claim_generator: m.claim_generator.clone(),
        claim_version: m.claim_version(),
        is_active,
        signature,
        actions,
        ingredients,
        assertion_labels: m.assertions().iter().map(|a| a.label().to_string()).collect(),
        ai_generated,
    }
}

/// Pull the `c2pa.actions` assertion, which is the edit history.
fn extract_actions(m: &Manifest) -> Vec<ActionItem> {
    let Some(assertion) = m.assertions().iter().find(|a| a.label().starts_with("c2pa.actions")) else {
        return Vec::new();
    };
    let Ok(value) = assertion.value() else {
        return Vec::new();
    };
    let Some(list) = value.get("actions").and_then(Value::as_array) else {
        return Vec::new();
    };

    list.iter()
        .map(|a| {
            let action = a.get("action").and_then(Value::as_str).unwrap_or("unknown").to_string();
            let dst = a
                .get("digitalSourceType")
                .and_then(Value::as_str)
                .map(str::to_string);
            ActionItem {
                label: action_label(&action).to_string(),
                software_agent: a
                    .get("softwareAgent")
                    .and_then(|s| s.as_str().map(str::to_string).or_else(|| {
                        // v2 manifests nest this as an object with a name.
                        s.get("name").and_then(Value::as_str).map(str::to_string)
                    })),
                when: a.get("when").and_then(Value::as_str).map(str::to_string),
                source_label: dst.as_deref().map(|d| source_type_label(d).to_string()),
                digital_source_type: dst,
                action,
            }
        })
        .collect()
}

fn action_label(action: &str) -> &str {
    match action {
        "c2pa.created" => "Created",
        "c2pa.opened" => "Opened",
        "c2pa.placed" => "Placed into another asset",
        "c2pa.edited" => "Edited",
        "c2pa.cropped" => "Cropped",
        "c2pa.resized" => "Resized",
        "c2pa.colorAdjustments" => "Colour adjusted",
        "c2pa.drawing" => "Drawn on",
        "c2pa.filtered" => "Filtered",
        "c2pa.orientation" => "Reoriented",
        "c2pa.published" => "Published",
        "c2pa.converted" => "Format converted",
        "c2pa.repackaged" => "Repackaged",
        "c2pa.transcoded" => "Transcoded",
        "c2pa.unknown" => "Unspecified change",
        other => other,
    }
}

/// IPTC digital source types. The algorithmic ones are the reason anyone looks.
fn source_type_label(uri: &str) -> &str {
    if uri.contains("trainedAlgorithmicMedia") {
        "Generated by a trained algorithm (AI)"
    } else if uri.contains("compositeSynthetic") {
        "Composite including synthetic elements"
    } else if uri.contains("algorithmicMedia") {
        "Algorithmically produced"
    } else if uri.contains("digitalCapture") {
        "Captured by a digital camera"
    } else if uri.contains("computationalCapture") {
        "Computational capture"
    } else if uri.contains("humanEdits") {
        "Edited by a person"
    } else if uri.contains("softwareImage") {
        "Created in software"
    } else {
        "Other source type"
    }
}

/// Codes an offline build will always produce, because checking them requires
/// a trust list we deliberately do not consult.
fn is_expected_offline(code: &str) -> bool {
    matches!(code, "signingCredential.untrusted" | "timeStamp.untrusted")
}

fn collect_statuses(reader: &Reader) -> (Vec<StatusItem>, Vec<StatusItem>, Vec<StatusItem>) {
    let Some(results) = reader.validation_results() else {
        return (Vec::new(), Vec::new(), Vec::new());
    };
    let Some(codes) = results.active_manifest() else {
        return (Vec::new(), Vec::new(), Vec::new());
    };
    let (expected, real): (Vec<_>, Vec<_>) = to_items(codes.failure())
        .into_iter()
        .partition(|s| is_expected_offline(&s.code));
    (real, expected, to_items(codes.informational()))
}

/// `ValidationStatus` is serialised rather than read field by field: the C2PA
/// spec fixes these JSON names, which makes this resilient to SDK churn.
fn to_items<T: Serialize>(list: &[T]) -> Vec<StatusItem> {
    list.iter()
        .filter_map(|s| serde_json::to_value(s).ok())
        .map(|v| {
            let code = v.get("code").and_then(Value::as_str).unwrap_or("unknown").to_string();
            StatusItem {
                meaning: status_meaning(&code).to_string(),
                explanation: v.get("explanation").and_then(Value::as_str).map(str::to_string),
                url: v.get("url").and_then(Value::as_str).map(str::to_string),
                code,
            }
        })
        .collect()
}

fn status_meaning(code: &str) -> &str {
    match code {
        "claimSignature.validated" => "The manifest's signature is cryptographically sound.",
        "claimSignature.mismatch" => "The signature does not match the manifest — it has been altered since signing.",
        "claimSignature.missing" => "The manifest carries no signature.",
        "signingCredential.trusted" => "The signing certificate chains to a configured trust anchor.",
        "signingCredential.untrusted" => "The signer is not on a trust list. Offline, no trust list is consulted, so this is expected rather than suspicious.",
        "signingCredential.expired" => "The signing certificate had expired at the time of signing.",
        "signingCredential.revoked" => "The signing certificate was revoked.",
        "signingCredential.invalid" => "The signing certificate is malformed or unusable.",
        "timeStamp.trusted" => "The timestamp is from a trusted authority.",
        "timeStamp.untrusted" => "The timestamp authority is not on a trust list.",
        "timeStamp.mismatch" => "The timestamp does not match the signature.",
        "assertion.hashedURI.mismatch" => "An assertion's hash does not match its content — the manifest has been modified.",
        "assertion.dataHash.mismatch" => "The pixels no longer match the hash recorded at signing. The image has been changed since the credential was applied.",
        "assertion.bmffHash.mismatch" => "The media data no longer matches the recorded hash.",
        "assertion.missing" => "A required assertion is absent.",
        "assertion.undeclared" => "An assertion is present that the claim never declared.",
        "algorithmUnsupported" => "The manifest uses a hash or signature algorithm this build cannot check.",
        "general.error" => "The SDK reported a general validation error.",
        _ => "See the C2PA specification for this status code.",
    }
}

/// Build the verdict, keeping "the maths checks out" separate from
/// "you should believe the signer".
fn verdict(
    state: ValidationState,
    failures: &[StatusItem],
    embedded: bool,
    remote_url: Option<&str>,
) -> (String, String) {
    // A broken hard binding is the finding that matters most, so it leads.
    let binding_broken = failures.iter().any(|f| f.code.contains("dataHash.mismatch") || f.code.contains("bmffHash.mismatch"));
    let manifest_altered = failures.iter().any(|f| {
        f.code.contains("hashedURI.mismatch") || f.code.contains("claimSignature.mismatch")
    });

    let where_from = if embedded {
        String::new()
    } else if let Some(u) = remote_url {
        format!(" The manifest is referenced remotely ({u}) and was not fetched.")
    } else {
        " The manifest is not embedded in this file.".into()
    };

    match state {
        ValidationState::Invalid if binding_broken => (
            "Content Credential does not match this image".into(),
            format!(
                "The signature covers a different set of pixels than the ones in this file. \
                 The image has been altered since the credential was applied.{where_from}"
            ),
        ),
        ValidationState::Invalid if manifest_altered => (
            "Content Credential has been tampered with".into(),
            format!("The manifest's own contents fail their integrity check.{where_from}"),
        ),
        ValidationState::Invalid => (
            "Content Credential failed validation".into(),
            format!("One or more checks failed; see the status codes below.{where_from}"),
        ),
        ValidationState::Valid => (
            "Signature valid · signer not verified".into(),
            format!(
                "The signature is cryptographically sound and the image matches what was \
                 signed. Whether the signer is who they claim to be has NOT been checked: \
                 that needs a trust list, and Minzar stays offline.{where_from}"
            ),
        ),
        ValidationState::Trusted => (
            "Signature valid · signer trusted".into(),
            format!(
                "The signature is sound, the image matches what was signed, and the \
                 certificate chains to a configured trust anchor.{where_from}"
            ),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, RgbImage};
    use std::io::Write;

    fn tmp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-c2pa-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn a_plain_image_reports_absent_not_an_error() {
        // The common case by far. It must never read as a failure.
        let p = tmp("plain.png");
        RgbImage::from_pixel(16, 16, image::Rgb([3, 4, 5])).save(&p).unwrap();
        let r = read(&p).unwrap();
        assert!(!r.present);
        assert_eq!(r.source, "none");
        assert!(r.failures.is_empty());
        assert!(r.headline.contains("No Content Credentials"));
        // Wording must not imply wrongdoing.
        assert!(r.detail.contains("not evidence of tampering"));
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn a_jpeg_without_credentials_reports_absent() {
        let p = tmp("plain.jpg");
        let img = RgbImage::from_fn(48, 48, |x, y| image::Rgb([x as u8 * 5, y as u8 * 5, 60]));
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 85)
            .write_image(img.as_raw(), 48, 48, image::ExtendedColorType::Rgb8)
            .unwrap();
        std::fs::File::create(&p).unwrap().write_all(&buf).unwrap();
        let r = read(&p).unwrap();
        assert!(!r.present);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn garbage_input_does_not_panic() {
        let p = tmp("garbage.bin");
        std::fs::File::create(&p).unwrap().write_all(&[0x42u8; 900]).unwrap();
        let r = read(&p).unwrap();
        assert!(!r.present || r.state.as_deref() == Some("Invalid"));
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn remote_provenance_reference_is_detected_without_fetching() {
        // A file with no embedded manifest but an XMP provenance link must be
        // reported as "referenced, not fetched" rather than as having none.
        let p = tmp("remote.jpg");
        let img = RgbImage::from_pixel(16, 16, image::Rgb([9, 9, 9]));
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 80)
            .write_image(img.as_raw(), 16, 16, image::ExtendedColorType::Rgb8)
            .unwrap();
        buf.extend_from_slice(b"dcterms:provenance=\"https://example.invalid/manifests/abc\"");
        std::fs::File::create(&p).unwrap().write_all(&buf).unwrap();

        let found = remote_reference(&p);
        assert_eq!(found.as_deref(), Some("https://example.invalid/manifests/abc"));
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn absent_provenance_reference_returns_none() {
        let p = tmp("noref.bin");
        std::fs::File::create(&p).unwrap().write_all(b"nothing to see").unwrap();
        assert!(remote_reference(&p).is_none());
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn valid_state_never_claims_the_signer_is_verified() {
        // The wording guarantee: offline we cannot vouch for identity, and the
        // headline must not imply otherwise.
        let (headline, detail) = verdict(ValidationState::Valid, &[], true, None);
        assert!(headline.contains("not verified"), "headline was {headline:?}");
        assert!(detail.contains("NOT been checked"));
        assert!(!headline.to_lowercase().contains("trusted"));
    }

    #[test]
    fn trusted_state_is_worded_differently_from_valid() {
        let (trusted, _) = verdict(ValidationState::Trusted, &[], true, None);
        let (valid, _) = verdict(ValidationState::Valid, &[], true, None);
        assert_ne!(trusted, valid);
        assert!(trusted.contains("trusted"));
    }

    #[test]
    fn a_broken_hard_binding_leads_the_verdict() {
        let failures = vec![StatusItem {
            code: "assertion.dataHash.mismatch".into(),
            explanation: None,
            url: None,
            meaning: String::new(),
        }];
        let (headline, detail) = verdict(ValidationState::Invalid, &failures, true, None);
        assert!(headline.contains("does not match this image"), "got {headline:?}");
        assert!(detail.contains("altered since"));
    }

    #[test]
    fn remote_manifests_are_flagged_as_unfetched_in_the_detail() {
        let (_, detail) = verdict(ValidationState::Valid, &[], false, Some("https://example.invalid/m"));
        assert!(detail.contains("not fetched"), "got {detail:?}");
    }

    #[test]
    fn ai_source_types_are_labelled_plainly() {
        assert!(source_type_label("http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia")
            .contains("AI"));
        assert!(source_type_label("http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture")
            .contains("camera"));
    }

    #[test]
    fn untrusted_signer_is_explained_as_expected_offline() {
        // Someone reading this must not mistake it for a red flag.
        let m = status_meaning("signingCredential.untrusted");
        assert!(m.contains("expected"), "got {m:?}");
    }

    #[test]
    fn untrusted_signer_is_not_counted_as_a_real_failure() {
        // Offline this code always appears. Listing it as a failure would make
        // every genuinely valid credential look broken.
        assert!(is_expected_offline("signingCredential.untrusted"));
        assert!(is_expected_offline("timeStamp.untrusted"));
        // Anything that indicates actual damage must stay a real failure.
        assert!(!is_expected_offline("assertion.dataHash.mismatch"));
        assert!(!is_expected_offline("assertion.hashedURI.mismatch"));
        assert!(!is_expected_offline("claimSignature.mismatch"));
        assert!(!is_expected_offline("signingCredential.revoked"));
        assert!(!is_expected_offline("signingCredential.expired"));
    }

    #[test]
    fn a_remote_manifest_is_not_reported_as_damage() {
        // The SDK signals "go fetch this" as an error under an offline build.
        // Treating that as corruption would libel a perfectly healthy file.
        let r = remote_report("https://example.invalid/m/1".into());
        assert!(r.present);
        assert_eq!(r.source, "remote");
        assert_eq!(r.remote_url.as_deref(), Some("https://example.invalid/m/1"));
        assert!(r.state.is_none(), "no verdict is possible without the manifest");
        assert!(r.failures.is_empty());
        assert!(r.detail.contains("not a sign of a problem"));
        assert!(!r.headline.to_lowercase().contains("unreadable"));
    }

    #[test]
    fn known_action_labels_are_humanised_and_unknown_ones_pass_through() {
        assert_eq!(action_label("c2pa.created"), "Created");
        assert_eq!(action_label("c2pa.colorAdjustments"), "Colour adjusted");
        assert_eq!(action_label("com.example.custom"), "com.example.custom");
    }
}
