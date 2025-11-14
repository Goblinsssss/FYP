import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { User, Mail, Lock, Save, Camera, ArrowLeft, Upload } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/EditProfile.css';
import '../../styles/LoadingSpinner.css';
import '../../styles/Common.css';

const EditProfile = ({ onLogout }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'profile'); // 'profile' or 'password'
  
  // Profile form
  const [profileData, setProfileData] = useState({
    name: '',
    email: ''
  });
  
  // Profile picture state
  const [profilePic, setProfilePic] = useState(null);
  const [profilePicPreview, setProfilePicPreview] = useState(null);
  const [profilePicFile, setProfilePicFile] = useState(null);
  
  // Camera state
  const [showCamera, setShowCamera] = useState(false);
  const [stream, setStream] = useState(null);
  const [videoRef, setVideoRef] = useState(null);
  
  // Password form
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });
  
  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });
  const [passwordStrength, setPasswordStrength] = useState('');
  const [passwordValidation, setPasswordValidation] = useState({
    minLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumber: false,
    hasSpecial: false
  });
  
  const token = localStorage.getItem('token');
  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    setProfileData({
      name: storedUser.name || '',
      email: storedUser.email || ''
    });
    
    // Load existing profile picture if available
    if (storedUser.profile_pic) {
      setProfilePicPreview(storedUser.profile_pic);
    }
  }, []);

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

  const handleProfileChange = (e) => {
    setProfileData({
      ...profileData,
      [e.target.name]: e.target.value
    });
  };

  const handleProfilePicChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Validate file type
      if (!file.type.startsWith('image/')) {
        showToast('Please select an image file', 'error');
        return;
      }
      
      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        showToast('Image size must be less than 5MB', 'error');
        return;
      }
      
      setProfilePicFile(file);
      
      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setProfilePicPreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeProfilePic = () => {
    setProfilePicFile(null);
    setProfilePicPreview(null);
  };

  // Camera functions
  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          facingMode: 'user'
        }
      });
      setStream(mediaStream);
      setShowCamera(true);
    } catch (error) {
      console.error('Error accessing camera:', error);
      showToast('Unable to access camera. Please check permissions.', 'error');
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
    setShowCamera(false);
  };

  const capturePhoto = () => {
    if (videoRef) {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.videoWidth;
      canvas.height = videoRef.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoRef, 0, 0);
      
      canvas.toBlob((blob) => {
        const file = new File([blob], 'camera-photo.jpg', { type: 'image/jpeg' });
        setProfilePicFile(file);
        setProfilePicPreview(canvas.toDataURL('image/jpeg', 0.95));
        stopCamera();
      }, 'image/jpeg', 0.95);
    }
  };

  useEffect(() => {
    // Cleanup camera on unmount
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [stream]);

  useEffect(() => {
    // Attach stream to video element
    if (videoRef && stream) {
      videoRef.srcObject = stream;
    }
  }, [videoRef, stream]);

  const handlePasswordChange = (e) => {
    const { name, value } = e.target;
    setPasswordData({
      ...passwordData,
      [name]: value
    });
    
    if (name === 'newPassword') {
      checkPasswordStrength(value);
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();

    // Validation
    if (!profileData.name.trim()) {
      showToast('Name is required', 'error');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!profileData.email || !emailRegex.test(profileData.email)) {
      showToast('Please enter a valid email address', 'error');
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();
      formData.append('name', profileData.name);
      formData.append('email', profileData.email);
      
      // Add profile picture if changed
      if (profilePicFile) {
        formData.append('profile_pic', profilePicFile);
      }
      
      // If profile pic was removed (preview cleared but no file), send remove flag
      if (!profilePicPreview && !profilePicFile) {
        formData.append('remove_profile_pic', 'true');
      }

      const response = await axios.post(`${API_BASE_URL}/edit-profile.php`, formData, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      if (response.data.success) {
        // Update local storage with new data
        localStorage.setItem('token', response.data.token);
        localStorage.setItem('user', JSON.stringify(response.data.user));
        
        showToast('Profile updated successfully!', 'success');
        setTimeout(() => {
          navigate('/profile');
        }, 2000);
      }
    } catch (err) {
      console.error('Profile update error:', err);
      showToast(err.response?.data?.error || 'Failed to update profile', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();

    // Validation - For Google users, current password is optional (they can set a new password)
    if (storedUser.auth_provider !== 'google' && !passwordData.currentPassword) {
      showToast('Current password is required', 'error');
      return;
    }

    if (!passwordData.newPassword) {
      showToast('New password is required', 'error');
      return;
    }

    if (passwordData.newPassword.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }

    if (!/[A-Z]/.test(passwordData.newPassword)) {
      showToast('Password must contain at least one uppercase letter', 'error');
      return;
    }

    if (!/[a-z]/.test(passwordData.newPassword)) {
      showToast('Password must contain at least one lowercase letter', 'error');
      return;
    }

    if (!/[0-9]/.test(passwordData.newPassword)) {
      showToast('Password must contain at least one number', 'error');
      return;
    }

    if (!/[^A-Za-z0-9]/.test(passwordData.newPassword)) {
      showToast('Password must contain at least one special character', 'error');
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      showToast('New password and confirmation do not match', 'error');
      return;
    }

    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE_URL}/change-password.php`, passwordData, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.data.success) {
        showToast('Password changed successfully!', 'success');
        setPasswordData({
          currentPassword: '',
          newPassword: '',
          confirmPassword: ''
        });
        setPasswordStrength('');
      }
    } catch (err) {
      console.error('Password change error:', err);
      showToast(err.response?.data?.error || 'Failed to change password', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="user-page-content">
        <UserTopBar
          title={
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button 
                onClick={() => navigate('/profile')} 
                style={{ 
                  background: 'none', 
                  border: 'none', 
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  color: '#333',
                  padding: '5px'
                }}
              >
                <ArrowLeft size={24} />
              </button>
              <span>Edit Profile</span>
            </div>
          }
          user={storedUser}
          onLogout={onLogout}
        />

        <div className="learning-content">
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
                Profile Information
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
              <form onSubmit={handleProfileSubmit} className="edit-form">
                {/* Centered Profile Picture Section */}
                <div className="profile-picture-section-centered">
                  <div className="profile-pic-preview-large">
                    {profilePicPreview ? (
                      <img src={profilePicPreview} alt="Profile" />
                    ) : (
                      <div className="profile-pic-placeholder-large">
                        <User size={80} />
                      </div>
                    )}
                  </div>
                  
                  <div className="profile-pic-actions-row">
                    <label htmlFor="profile-pic-input" className="profile-action-btn change-btn">
                      <Upload size={18} />
                      <span>Change Picture</span>
                    </label>
                    <input
                      id="profile-pic-input"
                      type="file"
                      accept="image/*"
                      onChange={handleProfilePicChange}
                      style={{ display: 'none' }}
                    />
                    <button type="button" onClick={startCamera} className="profile-action-btn take-photo-btn">
                      <Camera size={18} />
                      <span>Take Photo</span>
                    </button>
                  </div>
                  
                  {profilePicPreview && (
                    <button type="button" onClick={removeProfilePic} className="remove-pic-btn">
                      <span>✕</span> Remove Photo
                    </button>
                  )}
                  
                  <p className="profile-pic-hint">
                    Accepted formats: JPG, PNG, GIF. Max size: 5MB
                  </p>
                </div>

                <div className="form-group">
                  <label htmlFor="name">
                    <User size={16} />
                    Full Name
                  </label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    value={profileData.name}
                    onChange={handleProfileChange}
                    placeholder="Enter your full name"
                    required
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
                    name="email"
                    value={profileData.email}
                    onChange={handleProfileChange}
                    placeholder="Enter your email"
                    required
                  />
                </div>

                <button type="submit" className="save-button" disabled={loading}>
                  <Save size={18} />
                  {loading ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            )}

            {activeTab === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="edit-form">
                <div className="form-group">
                  <label htmlFor="currentPassword">
                    <Lock size={16} />
                    Current Password
                  </label>
                  <div className="password-input-wrapper">
                    <input
                      type={showPasswords.current ? "text" : "password"}
                      id="currentPassword"
                      name="currentPassword"
                      value={passwordData.currentPassword}
                      onChange={handlePasswordChange}
                      placeholder="Enter current password"
                      required={storedUser.auth_provider !== 'google'}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPasswords({...showPasswords, current: !showPasswords.current})}
                      aria-label={showPasswords.current ? "Hide password" : "Show password"}
                    >
                      {showPasswords.current ? (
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
                  {storedUser.auth_provider === 'google' && (
                    <small style={{ color: '#666', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                      Leave blank if you signed in with Google
                    </small>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="newPassword">
                    <Lock size={16} />
                    New Password
                  </label>
                  <div className="password-input-wrapper">
                    <input
                      type={showPasswords.new ? "text" : "password"}
                      id="newPassword"
                      name="newPassword"
                      value={passwordData.newPassword}
                      onChange={handlePasswordChange}
                      placeholder="Enter new password"
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPasswords({...showPasswords, new: !showPasswords.new})}
                      aria-label={showPasswords.new ? "Hide password" : "Show password"}
                    >
                      {showPasswords.new ? (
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
                  <label htmlFor="confirmPassword">
                    <Lock size={16} />
                    Confirm New Password
                  </label>
                  <div className="password-input-wrapper">
                    <input
                      type={showPasswords.confirm ? "text" : "password"}
                      id="confirmPassword"
                      name="confirmPassword"
                      value={passwordData.confirmPassword}
                      onChange={handlePasswordChange}
                      placeholder="Confirm new password"
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPasswords({...showPasswords, confirm: !showPasswords.confirm})}
                      aria-label={showPasswords.confirm ? "Hide password" : "Show password"}
                    >
                      {showPasswords.confirm ? (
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

                <button type="submit" className="save-button" disabled={loading}>
                  <Save size={18} />
                  {loading ? 'Changing Password...' : 'Change Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Camera Modal */}
      {showCamera && (
        <div className="camera-modal" style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.9)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999
        }}>
          <div style={{ position: 'relative', maxWidth: '90%', maxHeight: '80vh' }}>
            <video
              ref={(ref) => setVideoRef(ref)}
              autoPlay
              playsInline
              style={{
                width: '100%',
                maxHeight: '70vh',
                borderRadius: '10px',
                transform: 'scaleX(-1)' // Mirror effect for selfie
              }}
            />
          </div>
          <div style={{ marginTop: '20px', display: 'flex', gap: '15px' }}>
            <button
              onClick={capturePhoto}
              style={{
                padding: '12px 30px',
                backgroundColor: '#4CAF50',
                color: 'white',
                border: 'none',
                borderRadius: '25px',
                fontSize: '16px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <Camera size={20} />
              Capture Photo
            </button>
            <button
              onClick={stopCamera}
              style={{
                padding: '12px 30px',
                backgroundColor: '#f44336',
                color: 'white',
                border: 'none',
                borderRadius: '25px',
                fontSize: '16px',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default EditProfile;
