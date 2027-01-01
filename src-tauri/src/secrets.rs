//! API anahtarları. Dosyaya yazılmaz; Windows Kimlik Bilgileri Yöneticisi'nde
//! (Linux'ta Secret Service) durur.

use crate::error::Result;
use crate::model::ProviderId;

/// Geliştirme sürümü, kurulu uygulamanın kayıtlı anahtarlarına dokunmaz.
const SERVICE: &str =
    if cfg!(debug_assertions) { "Path of 50cr4735 (deneme)" } else { "Path of 50cr4735" };

pub fn get(provider: ProviderId) -> Result<Option<String>> {
    platform::get(SERVICE, provider.as_str())
}

pub fn set(provider: ProviderId, key: &str) -> Result<()> {
    platform::set(SERVICE, provider.as_str(), key)
}

pub fn clear(provider: ProviderId) -> Result<()> {
    platform::clear(SERVICE, provider.as_str())
}

#[cfg(desktop)]
mod platform {
    use keyring::{Entry, Error};

    use crate::error::{AppError, Code, Result};

    fn failed(error: Error) -> AppError {
        AppError::new(Code::Secret, error.to_string())
    }

    pub fn get(service: &str, user: &str) -> Result<Option<String>> {
        match Entry::new(service, user).and_then(|entry| entry.get_password()) {
            Ok(key) => Ok(Some(key)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(failed(error)),
        }
    }

    pub fn set(service: &str, user: &str, key: &str) -> Result<()> {
        Entry::new(service, user).and_then(|entry| entry.set_password(key)).map_err(failed)
    }

    pub fn clear(service: &str, user: &str) -> Result<()> {
        match Entry::new(service, user).and_then(|entry| entry.delete_credential()) {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(failed(error)),
        }
    }
}

/// Android sürümünde Keystore'a bağlanacak.
#[cfg(mobile)]
mod platform {
    use crate::error::{AppError, Code, Result};

    pub fn get(_service: &str, _user: &str) -> Result<Option<String>> {
        Ok(None)
    }

    pub fn set(_service: &str, _user: &str, _key: &str) -> Result<()> {
        Err(AppError::new(Code::Secret, "bu sistemde henuz desteklenmiyor"))
    }

    pub fn clear(_service: &str, _user: &str) -> Result<()> {
        Ok(())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::platform;

    #[test]
    fn keys_round_trip_through_the_credential_manager() {
        let service = format!("pos-test-{}", uuid::Uuid::new_v4());
        assert_eq!(platform::get(&service, "x").unwrap(), None);
        platform::set(&service, "x", "deneme-ışık").unwrap();
        assert_eq!(platform::get(&service, "x").unwrap().as_deref(), Some("deneme-ışık"));
        platform::clear(&service, "x").unwrap();
        assert_eq!(platform::get(&service, "x").unwrap(), None);
        platform::clear(&service, "x").unwrap();
    }
}
