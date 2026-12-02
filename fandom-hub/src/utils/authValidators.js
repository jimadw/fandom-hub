export const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
export const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.#_-])[A-Za-z\d@$!%*?&.#_-]{8,}$/;

/**
 * Validates a username against ^[a-zA-Z0-9_]{3,20}$.
 */
export const validateUsername = (username) => {
  const value = typeof username === 'string' ? username.trim() : '';
  if (!value) {
    return { valid: false, error: 'Username is required.' };
  }
  if (!USERNAME_REGEX.test(value)) {
    return {
      valid: false,
      error:
        'Username must be 3–20 characters using only letters, numbers, and underscores (_).',
    };
  }
  return { valid: true, error: '' };
};

/**
 * Validates an email address against ^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$.
 */
export const validateEmail = (email) => {
  const value = typeof email === 'string' ? email.trim() : '';
  if (!value) {
    return { valid: false, error: 'Email is required.' };
  }
  if (!EMAIL_REGEX.test(value)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  return { valid: true, error: '' };
};

/**
 * Validates password strength and allowed characters.
 */
export const validatePassword = (password) => {
  const value = typeof password === 'string' ? password : '';
  if (!value) {
    return { valid: false, error: 'Password is required.' };
  }
  if (value.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (!/[a-z]/.test(value)) {
    return {
      valid: false,
      error: 'Password must include at least 1 lowercase letter.',
    };
  }
  if (!/[A-Z]/.test(value)) {
    return {
      valid: false,
      error: 'Password must include at least 1 uppercase letter.',
    };
  }
  if (!/\d/.test(value)) {
    return { valid: false, error: 'Password must include at least 1 number.' };
  }
  if (!/[@$!%*?&.#_-]/.test(value)) {
    return {
      valid: false,
      error:
        'Password must include at least 1 special character (@$!%*?&.#_-).',
    };
  }
  if (!PASSWORD_REGEX.test(value)) {
    return {
      valid: false,
      error:
        'Password contains unsupported characters. Allowed symbols: @$!%*?&.#_-',
    };
  }
  return { valid: true, error: '' };
};

/**
 * Validates all fields for the Sign Up form.
 */
export const validateSignUpForm = ({ username, email, password }) => {
  const usernameResult = validateUsername(username);
  if (!usernameResult.valid) {
    return { valid: false, message: usernameResult.error };
  }

  const emailResult = validateEmail(email);
  if (!emailResult.valid) {
    return { valid: false, message: emailResult.error };
  }

  const passwordResult = validatePassword(password);
  if (!passwordResult.valid) {
    return { valid: false, message: passwordResult.error };
  }

  return { valid: true, message: '' };
};

/**
 * Validates login input supporting either Email or Username plus Password.
 */
export const validateLoginForm = ({ identifier, password }) => {
  const value = typeof identifier === 'string' ? identifier.trim() : '';
  if (!value) {
    return { valid: false, message: 'Email or username is required.' };
  }

  if (value.includes('@')) {
    const emailResult = validateEmail(value);
    if (!emailResult.valid) {
      return { valid: false, message: emailResult.error };
    }
  } else {
    const usernameResult = validateUsername(value);
    if (!usernameResult.valid) {
      return {
        valid: false,
        message: 'Enter a valid email address or username (3–20 alphanumeric/_ chars).',
      };
    }
  }

  if (!password) {
    return { valid: false, message: 'Password is required.' };
  }

  return { valid: true, message: '' };
};
