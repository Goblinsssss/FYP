import React, { useState, useEffect } from 'react';
import { User, Lock, Mail, Save, Eye, EyeOff } from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/EditProfile.css';
import '../../styles/Common.css';

const Settings = ({ onSessionExpired }) => {
  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
  const [activeTab, setActiveTab] = useState('profile');
  
  const [adminInfo, setAdminInfo] = useState({
    name: storedUser.name || 'Admin',
    email: storedUser.email || '',
    createdAt: storedUser.createdAt || ''
  });
  
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });
  
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [errors, setErrors] = useState({});

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Password validation state
  const [passwordValidation, setPasswordValidation] = useState({
    minLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumber: false,
    hasSpecial: false
  });

  useEffect(() => {
    fetchAdminInfo();
  }, []);

  // Real-time password validation
  useEffect(() => {
    setPasswordValidation({
      minLength: passwordForm.newPassword.length >= 8,
      hasUppercase: /[A-Z]/.test(passwordForm.newPassword),
      hasLowercase: /[a-z]/.test(passwordForm.newPassword),
      hasNumber: /[0-9]/.test(passwordForm.newPassword),
      hasSpecial: /[^A-Za-z0-9]/.test(passwordForm.newPassword)
    });
  }, [passwordForm.newPassword]);

  const fetchAdminInfo = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_BASE_URL}/profile.php`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.data.success) {
        setAdminInfo({
          name: response.data.user.name || storedUser.name || 'Admin',
          email: response.data.user.email || '',
          createdAt: response.data.user.createdAt || ''
        });
      } else {
        showToast(response.data.error || 'Failed to load admin info', 'error');
      }
      setLoading(false);
    } catch (error) {
      console.error('Error fetching admin info:', error);
      if (error.response?.status === 401) {
        onSessionExpired();
      } else {
        showToast('Failed to load admin info', 'error');
      }
      setLoading(false);
    }
  };

  const validatePasswordForm = () => {
    const newErrors = {};

    if (!passwordForm.currentPassword) {
      newErrors.currentPassword = 'Current password is required';
    }

    if (!passwordForm.newPassword) {
      newErrors.newPassword = 'New password is required';
    } else if (!passwordValidation.minLength || !passwordValidation.hasUppercase || 
               !passwordValidation.hasLowercase || !passwordValidation.hasNumber || 
               !passwordValidation.hasSpecial) {
      newErrors.newPassword = 'Password must meet all requirements';
    }

    if (!passwordForm.confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your new password';
    } else if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    setErrors({});

    if (!validatePasswordForm()) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const response = await axios.post(
        `${API_BASE_URL}/users.php?action=change-password`,
        {
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword
        },
        {
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (response.data.success) {
        showToast('Password changed successfully!', 'success');
        setPasswordForm({
          currentPassword: '',
          newPassword: '',
          confirmPassword: ''
        });
        setMessage({ type: '', text: '' });
      } else {
        showToast(response.data.message || 'Failed to change password', 'error');
      }
    } catch (error) {
      console.error('Error changing password:', error);
      if (error.response?.status === 401) {
        onSessionExpired();
      } else {
        showToast(error.response?.data?.message || 'Failed to change password. Please try again.', 'error');
      }
    }
  };

  if (loading) {
    return (
      <div className="edit-profile-container">
        <div className="loading">Loading settings...</div>
      </div>
    );
  }

  return (
    <div className="edit-profile-container">
      {/* Toast Notification */}
      {toast.show && (
        <div className={`toast ${toast.type}`}>
          {toast.message}
        </div>
      )}

      <div className="edit-profile-tabs">
        <button
          className={`tab-button ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => setActiveTab('profile')}
        >
          <User size={18} />
          Account Information
        </button>
        <button
          className={`tab-button ${activeTab === 'password' ? 'active' : ''}`}
          onClick={() => setActiveTab('password')}
        >
          <Lock size={18} />
          Change Password
        </button>
      </div>

      {activeTab === 'profile' && (
        <div className="edit-form">
          <div className="form-group">
            <label htmlFor="name">
              <User size={16} />
              Name
            </label>
            <input
              type="text"
              id="name"
              value={adminInfo.name}
              disabled
              style={{ background: '#f9fafb', cursor: 'not-allowed' }}
            />
          </div>

          <div className="form-group">
            <label htmlFor="email">
              <Mail size={16} />
              Email Address
            </label>
            <input
              type="email"
              id="email"
              value={adminInfo.email}
              disabled
              style={{ background: '#f9fafb', cursor: 'not-allowed' }}
            />
          </div>
        </div>
      )}

      {activeTab === 'password' && (
        <form onSubmit={handlePasswordChange} className="edit-form">
          <div className="form-group">
            <label htmlFor="currentPassword">
              <Lock size={16} />
              Current Password
            </label>
            <div className="password-input-wrapper">
              <input
                type={showPasswords.current ? 'text' : 'password'}
                id="currentPassword"
                value={passwordForm.currentPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                placeholder="Enter your current password"
                className={errors.currentPassword ? 'error' : ''}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPasswords({ ...showPasswords, current: !showPasswords.current })}
              >
                {showPasswords.current ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            {errors.currentPassword && <span className="error-message">{errors.currentPassword}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="newPassword">
              <Lock size={16} />
              New Password
            </label>
            <div className="password-input-wrapper">
              <input
                type={showPasswords.new ? 'text' : 'password'}
                id="newPassword"
                value={passwordForm.newPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                placeholder="Enter new password"
                className={errors.newPassword ? 'error' : ''}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPasswords({ ...showPasswords, new: !showPasswords.new })}
              >
                {showPasswords.new ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            {errors.newPassword && <span className="error-message">{errors.newPassword}</span>}
            
            {/* Password Requirements */}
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
          </div>

          <div className="form-group">
            <label htmlFor="confirmPassword">
              <Lock size={16} />
              Confirm New Password
            </label>
            <div className="password-input-wrapper">
              <input
                type={showPasswords.confirm ? 'text' : 'password'}
                id="confirmPassword"
                value={passwordForm.confirmPassword}
                onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                placeholder="Re-enter your new password"
                className={errors.confirmPassword ? 'error' : ''}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPasswords({ ...showPasswords, confirm: !showPasswords.confirm })}
              >
                {showPasswords.confirm ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
            {errors.confirmPassword && <span className="error-message">{errors.confirmPassword}</span>}
          </div>

          <button type="submit" className="save-button">
            <Save size={18} />
            Update Password
          </button>
        </form>
      )}
    </div>
  );
};

export default Settings;





