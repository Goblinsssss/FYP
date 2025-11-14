import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/auth.css';

const ResetPassword = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState('');
  const [formData, setFormData] = useState({
    newPassword: '',
    confirmPassword: ''
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordStrength, setPasswordStrength] = useState('');
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [passwordValidation, setPasswordValidation] = useState({
    minLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumber: false,
    hasSpecial: false
  });

  useEffect(() => {
    // Don't process if we're redirecting
    if (isRedirecting) return;

    const resetToken = searchParams.get('token');
    console.log('ResetPassword useEffect - token from URL:', resetToken ? 'Present' : 'Missing');
    if (!resetToken) {
      console.log('No token found, setting error');
      setError('Invalid reset link. Please request a new password reset.');
      setToken('');
    } else {
      console.log('Token found, clearing errors and setting token');
      setError(''); // Clear error if token is valid
      setSuccess(''); // Also clear any previous success messages
      setToken(resetToken);
    }
  }, [searchParams, isRedirecting]);

  // Handle redirect when password is reset successfully
  useEffect(() => {
    if (success && success.includes('successfully')) {
      // Redirect is already handled in handleSubmit with navigate('/login', { replace: true })
      // This useEffect just ensures we go to login if somehow redirect didn't complete
      // But we won't set isRedirecting here to avoid token validation errors
      console.log('useEffect: Password reset successful, redirect should be in progress');
    }
  }, [success, navigate]);

  const checkPasswordStrength = (password) => {
    if (password.length === 0) {
      setPasswordStrength('');
      setPasswordValidation({
        minLength: false,
        hasUppercase: false,
        hasLowercase: false,
        hasNumber: false,
        hasSpecial: false
      });
      return;
    }
    
    const minLength = password.length >= 8;
    const hasUppercase = /[A-Z]/.test(password);
    const hasLowercase = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);

    setPasswordValidation({
      minLength,
      hasUppercase,
      hasLowercase,
      hasNumber,
      hasSpecial
    });

    // Determine strength
    let strength = 0;
    if (minLength) strength++;
    if (hasUppercase) strength++;
    if (hasLowercase) strength++;
    if (hasNumber) strength++;
    if (hasSpecial) strength++;

    if (strength <= 1) setPasswordStrength('weak');
    else if (strength <= 3) setPasswordStrength('medium');
    else setPasswordStrength('strong');
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value
    });

    if (name === 'newPassword') {
      checkPasswordStrength(value);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    // Validation
    if (!formData.newPassword) {
      setError('New password is required');
      return;
    }

    if (formData.newPassword.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    if (!/[A-Z]/.test(formData.newPassword)) {
      setError('Password must contain at least one uppercase letter');
      return;
    }

    if (!/[a-z]/.test(formData.newPassword)) {
      setError('Password must contain at least one lowercase letter');
      return;
    }

    if (!/[0-9]/.test(formData.newPassword)) {
      setError('Password must contain at least one number');
      return;
    }

    if (!/[^A-Za-z0-9]/.test(formData.newPassword)) {
      setError('Password must contain at least one special character');
      return;
    }

    if (formData.newPassword !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE_URL}/reset-password.php`, {
        token,
        newPassword: formData.newPassword,
        confirmPassword: formData.confirmPassword
      });

      if (response.data.success) {
        console.log('Password reset successful, state update triggered');
        setSuccess('Password has been reset successfully! Redirecting to login...');
        setIsRedirecting(true);  // Set redirecting flag to prevent token validation
        // Clear error to prevent showing old error messages
        setError('');
        setFormData({ newPassword: '', confirmPassword: '' }); // Clear form
        // Redirect after showing success message (shorter delay for better UX)
        setTimeout(() => {
          console.log('handleSubmit: Redirecting to login with hard refresh...');
          // Hard refresh: clear cache and reload
          window.location.href = '/login';
        }, 1500);
      }
    } catch (err) {
      console.error('Reset password error:', err);
      const errorMessage = err.response?.data?.error || 'Failed to reset password. Please try again.';
      setError(errorMessage);
      setSuccess(''); // Clear any success message if error occurs
    } finally {
      setLoading(false);
    }
  };

  if (!token && error && !success) {
    return (
      <div className="login-container">
        <div className="login-box">
          <h1 className="login-title">Our Grammar</h1>
          <h2 className="login-subtitle">Reset Password</h2>
          {error && <div className="error-message">{error}</div>}
          <div style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <button 
              onClick={() => window.location.href = '/forgot-password'}
              className="login-button" 
              style={{ textDecoration: 'none', textAlign: 'center', border: 'none', cursor: 'pointer' }}
            >
              Request New Reset Link
            </button>
            <button 
              onClick={() => window.location.href = '/login'}
              className="login-button" 
              style={{ textDecoration: 'none', textAlign: 'center', background: '#6b7280', border: 'none', cursor: 'pointer' }}
            >
              ← Back to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="login-container">
      <div className="login-box">
        <h1 className="login-title">Our Grammar</h1>
        <h2 className="login-subtitle">Reset Password</h2>

        {!success && error && (
          <div className="error-message">{error}</div>
        )}

        {success && <div className="success-message">{success}</div>}

        {!success && (
          <p className="forgot-password-description">
            Enter your new password below.
          </p>
        )}

        {token && !success && (
          <form onSubmit={handleSubmit} className="login-form">
            <div className="form-group">
              <label htmlFor="newPassword">New Password</label>
              <div className="password-input-wrapper">
                <input
                  type={showPassword ? "text" : "password"}
                  id="newPassword"
                  name="newPassword"
                  value={formData.newPassword}
                  onChange={handleChange}
                  placeholder="Enter new password"
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
              {passwordValidation && (
                <div className="password-requirements">
                  <div className={`requirement ${passwordValidation.minLength ? 'met' : 'unmet'}`}>
                    <span className="requirement-icon">{passwordValidation.minLength ? '✓' : '✗'}</span>
                    <span>At least 8 characters</span>
                  </div>
                  <div className={`requirement ${passwordValidation.hasUppercase ? 'met' : 'unmet'}`}>
                    <span className="requirement-icon">{passwordValidation.hasUppercase ? '✓' : '✗'}</span>
                    <span>Uppercase letter (A-Z)</span>
                  </div>
                  <div className={`requirement ${passwordValidation.hasLowercase ? 'met' : 'unmet'}`}>
                    <span className="requirement-icon">{passwordValidation.hasLowercase ? '✓' : '✗'}</span>
                    <span>Lowercase letter (a-z)</span>
                  </div>
                  <div className={`requirement ${passwordValidation.hasNumber ? 'met' : 'unmet'}`}>
                    <span className="requirement-icon">{passwordValidation.hasNumber ? '✓' : '✗'}</span>
                    <span>Number (0-9)</span>
                  </div>
                  <div className={`requirement ${passwordValidation.hasSpecial ? 'met' : 'unmet'}`}>
                    <span className="requirement-icon">{passwordValidation.hasSpecial ? '✓' : '✗'}</span>
                    <span>Special character (!@#$%^&*)</span>
                  </div>
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="confirmPassword">Confirm New Password</label>
              <div className="password-input-wrapper">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  id="confirmPassword"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="Confirm new password"
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                >
                  {showConfirmPassword ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button 
              type="submit" 
              className="login-button"
              disabled={loading}
            >
              {loading ? 'Resetting Password...' : 'Reset Password'}
            </button>
          </form>
        )}

        <div className="login-footer">
          <p>
            <button 
              onClick={() => window.location.href = '/login'}
              style={{
                background: 'none',
                border: 'none',
                color: '#1e3c72',
                cursor: 'pointer',
                fontSize: '14px',
                textDecoration: 'none',
                padding: 0
              }}
            >
              ← Back to Sign In
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
