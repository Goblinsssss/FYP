import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Bell, User, Settings, LogOut, ChevronDown } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/UserTopBar.css';

const UserTopBar = ({ 
  title, 
  user: userProp, 
  actions, 
  showProfile = true,
  showBell = true,
  onLogout 
}) => {
  const navigate = useNavigate();
  const [showDropdown, setShowDropdown] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const dropdownRef = useRef(null);

  // Read user from localStorage directly and update when it changes
  useEffect(() => {
    const loadUserFromStorage = () => {
      try {
        const userStr = localStorage.getItem('user');
        if (userStr) {
          const userData = JSON.parse(userStr);
          setCurrentUser(userData);
        }
      } catch (err) {
        console.error('Error reading user from localStorage:', err);
      }
    };

    // Load from localStorage first
    loadUserFromStorage();

    // Fetch fresh data from API once on mount to ensure we have the latest level
    const fetchUserData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        
        const response = await axios.get(`${API_BASE_URL}/user-progress.php`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (response.data.success && response.data.user) {
          const updatedUser = {
            ...JSON.parse(localStorage.getItem('user') || '{}'),
            learning_level: response.data.user.learning_level || null,
            total_xp: response.data.user.total_xp || 0
          };
          localStorage.setItem('user', JSON.stringify(updatedUser));
          setCurrentUser(updatedUser);
        }
      } catch (err) {
        // Log error but don't break the UI - data from localStorage is enough
        console.warn('UserTopBar: Could not fetch fresh user data (using cached):', err.response?.status || err.message);
      }
    };
    
    fetchUserData();

    // Listen for custom event when user levels up (immediate update)
    const handleLevelUpdate = (e) => {
      if (e.detail) {
        setCurrentUser(e.detail);
      } else {
        loadUserFromStorage();
      }
    };
    window.addEventListener('userLevelUpdated', handleLevelUpdate);

    // Check for localStorage changes periodically (fallback)
    const interval = setInterval(loadUserFromStorage, 2000);

    // Also listen for storage events (cross-tab updates)
    const handleStorageChange = (e) => {
      if (e.key === 'user') {
        loadUserFromStorage();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('userLevelUpdated', handleLevelUpdate);
    };
  }, []);

  // Use currentUser from localStorage, fallback to prop
  const user = currentUser || userProp;

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };

    if (showDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showDropdown]);

  const handleProfileClick = () => {
    setShowDropdown(!showDropdown);
  };

  const handleMenuClick = (path) => {
    setShowDropdown(false);
    navigate(path);
  };

  const handleLogout = () => {
    setShowDropdown(false);
    if (onLogout) {
      onLogout();
    }
    navigate('/login');
  };

  // Check if user has no learning level
  const hasNoLevel = !user?.learning_level || user?.learning_level === 'null' || user?.learning_level === 'undefined' || user?.learning_level === 'N/A';

  return (
    <>
      <header className="user-topbar">
        <div className="topbar-title">
          <h1>{title}</h1>
        </div>
        <div className="topbar-actions">
          {actions}
          {showBell && (
            <button className="topbar-icon-btn">
              <Bell size={20} />
            </button>
          )}
          {showProfile && user && (
          <div className="user-profile-wrapper" ref={dropdownRef}>
            <div className="user-profile-btn" onClick={handleProfileClick}>
              <div className="profile-avatar">
                {user?.profile_pic ? (
                  <img 
                    src={user.profile_pic} 
                    alt="Profile" 
                    style={{ 
                      width: '100%', 
                      height: '100%', 
                      borderRadius: '50%', 
                      objectFit: 'cover' 
                    }} 
                  />
                ) : (
                  user?.name?.charAt(0) || user?.username?.charAt(0) || 'U'
                )}
              </div>
              <div className="profile-info">
                <span className="profile-name">{user?.name || user?.username || 'User'}</span>
                <span className="profile-level">
                  Level: {user?.learning_level || user?.userLevel || user?.level || 'N/A'}
                </span>
              </div>
              <ChevronDown size={16} className={`dropdown-arrow ${showDropdown ? 'open' : ''}`} />
            </div>
            
            {showDropdown && (
              <div className="profile-dropdown">
                <div className="dropdown-header">
                  <div className="dropdown-avatar">
                    {user?.profile_pic ? (
                      <img 
                        src={user.profile_pic} 
                        alt="Profile" 
                        style={{ 
                          width: '100%', 
                          height: '100%', 
                          borderRadius: '50%', 
                          objectFit: 'cover' 
                        }} 
                      />
                    ) : (
                      user?.name?.charAt(0) || user?.username?.charAt(0) || 'U'
                    )}
                  </div>
                  <div className="dropdown-user-info">
                    <div className="dropdown-name">{user?.name || user?.username || 'User'}</div>
                    <div className="dropdown-email">{user?.email || ''}</div>
                  </div>
                </div>
                <div className="dropdown-divider"></div>
                <div className="dropdown-menu">
                  <button className="dropdown-item" onClick={() => handleMenuClick('/profile')}>
                    <User size={18} />
                    <span>My Profile</span>
                  </button>
                  <button className="dropdown-item" onClick={() => handleMenuClick('/edit-profile?tab=password')}>
                    <Settings size={18} />
                    <span>Settings</span>
                  </button>
                  <div className="dropdown-divider"></div>
                  <button className="dropdown-item logout-item" onClick={handleLogout}>
                    <LogOut size={18} />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
    
    {/* Global No Level Warning - Shows below topbar on all pages */}
    {hasNoLevel && (
      <div style={{
        background: '#fee2e2',
        border: '2px solid #dc2626',
        borderRadius: '8px',
        padding: '16px',
        margin: '20px',
        color: '#991b1b',
        cursor: 'pointer'
      }}
      onClick={() => navigate('/learning-path')}
      >
        <strong>No Learning Level:</strong> Please complete the test exercise below to get your level assigned. <span style={{ textDecoration: 'underline' }}>Click here</span>
      </div>
    )}
    </>
  );
};

export default UserTopBar;

