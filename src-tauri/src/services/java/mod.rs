pub mod detector;
pub mod installer;

pub use detector::{required_java_major, scan_all_java};
pub use installer::{download_adoptium_jre, download_jre_for_vendor};
