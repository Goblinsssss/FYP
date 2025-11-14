import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/auth.css';

const Login = ({ onLoginSuccess, onNavigateToRegister, onNavigateToForgotPassword }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [lockoutMessage, setLockoutMessage] = useState('');
  const googleButtonRef = useRef(null);

  // Load Google Sign-In script
  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      console.log('Google GSI script loaded');
      if (window.google && googleButtonRef.current) {
        try {
          window.google.accounts.id.initialize({
            client_id: '5943528233-0h5v7hnf4qqk96o68q3ro7anbs8aa9pa.apps.googleusercontent.com',
            callback: handleGoogleResponse,
            auto_select: false
          });
          
          // Render button in the container
          window.google.accounts.id.renderButton(
            googleButtonRef.current,
            {
              type: 'standard',
              theme: 'outline',
              size: 'large',
              text: 'continue_with'
            }
          );
          console.log('Google Sign-In button rendered');
        } catch (error) {
          console.error('Google Sign-In error:', error);
        }
      }
    };
    script.onerror = () => {
      console.error('Failed to load Google GSI script');
    };
    document.body.appendChild(script);

    return () => {
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, []);

  const handleGoogleResponse = async (response) => {
    try {
      setLoading(true);
      setError('');

      const res = await axios.post(`${API_BASE_URL}/gmail-login.php`, 
        {
          idToken: response.credential
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          }
        }
      );

      if (res.data.success) {
        // SCENARIO 1 & 2: Existing user (with or without Google linked) - LOGIN
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));

        if (onLoginSuccess) {
          onLoginSuccess(res.data.user);
        }
      } else if (res.data.needsRegistration) {
        // SCENARIO 3: Brand new user - REDIRECT TO SIGNUP
        console.log('New user detected, redirecting to signup page');
        if (onNavigateToRegister) {
          sessionStorage.setItem('googleEmail', res.data.email);
          sessionStorage.setItem('googleName', res.data.name || '');
          sessionStorage.setItem('googleId', res.data.google_id || '');
          onNavigateToRegister();
        } else {
          setError('Please sign up first to create an account');
        }
      }
    } catch (err) {
      console.error('Google login error:', err);
      console.error('Response:', err.response?.data);
      console.error('Request:', err.request);
      
      // Check if this is a new user error (user not found scenario)
      const errorMsg = err.response?.data?.error || 'Google login failed. Please try again.';
      
      // If it's a "user not found" or similar scenario, offer to register
      if (err.response?.status === 404 || errorMsg.includes('not found')) {
        setError(`No account found for this email. Would you like to ${onNavigateToRegister ? 'sign up?' : 'try again?'}`);
      } else {
        setError(errorMsg);
      }
    } finally {
      setLoading(false);
    }
  };

  const validateEmail = (email) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLockoutMessage('');

    // Client-side validation
    if (!email || !password) {
      setError('Email and password are required');
      return;
    }

    if (!validateEmail(email)) {
      setError('Please enter a valid email address');
      return;
    }

    // Remove password length validation for login page only
    // Users should be able to attempt login with any password they entered

    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE_URL}/login.php`, {
        email,
        password
      });

      if (response.data.success) {
        localStorage.setItem('token', response.data.token);
        localStorage.setItem('user', JSON.stringify(response.data.user));

        if (onLoginSuccess) {
          onLoginSuccess(response.data.user);
        }
      }
    } catch (err) {
      console.error('Login error:', err);
      const status = err.response?.status;
      const errorMsg = err.response?.data?.error || 'Login failed. Please try again.';
      
      if (status === 423) {
        setLockoutMessage(errorMsg);
      } else {
        setError(errorMsg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    // Button click is handled directly by Google SDK now
    // No need for custom logic
  };

  const handleQuickLogin = (userType) => {
    if (userType === 'admin') {
      setEmail('admin@ourgrammar.com');
      setPassword('admin123');
    }
  };

  return (
    <div className="login-container">
      <div className="login-box">
        <h1 className="login-title">Our Grammar</h1>
        <h2 className="login-subtitle">Sign In</h2>

        {error && <div className="error-message">{error}</div>}
        {lockoutMessage && (
          <div className="lockout-message">
            <div className="lockout-icon">🔒</div>
            <div className="lockout-content">
              <strong className="lockout-title">Account Temporarily Locked</strong>
              <p className="lockout-text">{lockoutMessage}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <div className="password-input-wrapper">
              <input
                type={showPassword ? "text" : "password"}
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                autoComplete="current-password"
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
          </div>

          <div className="forgot-password-link">
            <a href="#" onClick={(e) => { e.preventDefault(); onNavigateToForgotPassword && onNavigateToForgotPassword(); }}>
              Forgot Password?
            </a>
          </div>

          <button 
            type="submit" 
            className="login-button"
            disabled={loading}
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="divider">
          <span>OR</span>
        </div>

        <div 
          ref={googleButtonRef}
          className="google-button-container"
          style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}
        />

        <button 
          type="button" 
          className="google-button"
          onClick={handleGoogleLogin}
          style={{ display: 'none' }}
        >
          <svg className="google-icon" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continue with Google
        </button>

        <div className="quick-login">
          <p>Quick Login:</p>
          <button 
            type="button" 
            className="quick-login-btn"
            onClick={() => handleQuickLogin('admin')}
          >
            Admin Login
          </button>
        </div>

        <div className="login-footer">
          <p>Don't have an account? <a href="#" onClick={(e) => { e.preventDefault(); onNavigateToRegister && onNavigateToRegister(); }}>Sign Up</a></p>
        </div>
      </div>
    </div>
  );
};

export default Login;



