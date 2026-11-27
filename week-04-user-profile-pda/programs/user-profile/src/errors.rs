use anchor_lang::prelude::*;

/// Пользовательские ошибки программы User Profile.
#[error_code]
pub enum ProfileError {
    #[msg("Имя пользователя не может быть пустым.")]
    EmptyUsername,

    #[msg("Имя пользователя превышает максимальную длину 32 символа.")]
    UsernameTooLong,

    #[msg("Описание профиля (bio) превышает максимальную длину 256 символов.")]
    BioTooLong,

    #[msg("У вас нет прав для изменения или удаления этого профиля.")]
    Unauthorized,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_profile_error_discriminants() {
        assert_eq!(ProfileError::EmptyUsername as u32, 0);
        assert_eq!(ProfileError::UsernameTooLong as u32, 1);
        assert_eq!(ProfileError::BioTooLong as u32, 2);
        assert_eq!(ProfileError::Unauthorized as u32, 3);

        let offset = anchor_lang::error::ERROR_CODE_OFFSET;
        assert_eq!(offset + (ProfileError::EmptyUsername as u32), 6000);
        assert_eq!(offset + (ProfileError::UsernameTooLong as u32), 6001);
        assert_eq!(offset + (ProfileError::BioTooLong as u32), 6002);
        assert_eq!(offset + (ProfileError::Unauthorized as u32), 6003);
    }
}
