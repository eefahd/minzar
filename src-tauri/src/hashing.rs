//! Streamed file hashing.

use crate::error::AppResult;
use serde::Serialize;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

#[derive(Serialize, Debug, Clone)]
pub struct Hashes {
    pub md5: String,
    pub sha256: String,
}

const CHUNK: usize = 64 * 1024;

/// Hash a file with MD5 and SHA-256 in a single pass.
///
/// Streamed rather than `fs::read` so a large TIFF doesn't pull its whole
/// size into memory just to be digested.
pub fn hash_file(path: &Path) -> AppResult<Hashes> {
    use md5::{Digest, Md5};
    use sha2::Sha256;

    let mut r = BufReader::with_capacity(CHUNK, File::open(path)?);
    let mut md5 = Md5::new();
    let mut sha = Sha256::new();
    let mut buf = vec![0u8; CHUNK];

    loop {
        let n = r.read(&mut buf)?;
        if n == 0 {
            break;
        }
        md5.update(&buf[..n]);
        sha.update(&buf[..n]);
    }

    Ok(Hashes {
        md5: format!("{:x}", md5.finalize()),
        sha256: format!("{:x}", sha.finalize()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn tmp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-hash-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn matches_known_vectors_for_empty_input() {
        let p = tmp("empty");
        File::create(&p).unwrap();
        let h = hash_file(&p).unwrap();
        assert_eq!(h.md5, "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(
            h.sha256,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn matches_known_vectors_for_abc() {
        let p = tmp("abc");
        File::create(&p).unwrap().write_all(b"abc").unwrap();
        let h = hash_file(&p).unwrap();
        assert_eq!(h.md5, "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(
            h.sha256,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn chunk_boundaries_do_not_corrupt_the_digest() {
        // Spans several reads, and deliberately straddles the 64 KiB boundary.
        let p = tmp("large");
        let data: Vec<u8> = (0..(CHUNK * 2 + 1234)).map(|i| (i % 251) as u8).collect();
        File::create(&p).unwrap().write_all(&data).unwrap();

        let streamed = hash_file(&p).unwrap();

        // Compare against a single-shot digest of the same bytes.
        use md5::{Digest, Md5};
        use sha2::Sha256;
        let mut m = Md5::new();
        m.update(&data);
        let mut s = Sha256::new();
        s.update(&data);

        assert_eq!(streamed.md5, format!("{:x}", m.finalize()));
        assert_eq!(streamed.sha256, format!("{:x}", s.finalize()));
        let _ = std::fs::remove_file(p);
    }
}
