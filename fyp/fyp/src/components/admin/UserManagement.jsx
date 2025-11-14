import React, { useState, useEffect } from 'react';
import { Search, Plus, Eye, Edit2, UserX, UserCheck, X, ArrowUpDown, FilterX, Unlock } from 'lucide-react';
import axios from 'axios';
import Pagination from '../shared/Pagination';
import '../../styles/UserManagement.css';

const UserManagement = () => {
  const [users, setUsers] = useState([]);
  const [filteredUsers, setFilteredUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [xpRange, setXpRange] = useState({ min: '', max: '' });
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sortConfig, setSortConfig] = useState({ key: 'userID', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    learning_level: null,
    total_xp: 0,
    login_streak: 0,
    subscriptionTier: 'free',
    isActive: 1
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState({});
  const [passwordValidation, setPasswordValidation] = useState({
    minLength: false,
    hasUppercase: false,
    hasLowercase: false,
    hasNumber: false,
    hasSpecial: false
  });

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Fetch users from backend
  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const response = await axios.get('http://localhost/FYPs/api/users.php');
      setUsers(response.data);
      setFilteredUsers(response.data);
    } catch (error) {
      console.error('Error fetching users:', error);
      showToast('Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setXpRange({ min: '', max: '' });
  };

  // Search and filter
  useEffect(() => {
    let filtered = users.filter(user => {
      const matchesSearch = 
        user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = 
        statusFilter === 'all' ||
        (statusFilter === 'active' && user.isActive === 1) ||
        (statusFilter === 'inactive' && user.isActive === 0);
      
      const matchesXP = 
        (xpRange.min === '' || user.total_xp >= parseInt(xpRange.min)) &&
        (xpRange.max === '' || user.total_xp <= parseInt(xpRange.max));
      
      return matchesSearch && matchesStatus && matchesXP;
    });
    
    // Apply sorting
    filtered = sortData(filtered, sortConfig.key, sortConfig.direction);
    setFilteredUsers(filtered);
    setCurrentPage(1); // Reset to first page when search/filter changes
  }, [searchTerm, statusFilter, xpRange, users, sortConfig]);

  // Sorting function
  const sortData = (data, key, direction) => {
    return [...data].sort((a, b) => {
      let aValue = a[key];
      let bValue = b[key];

      // Handle null/undefined values
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      // Special handling for numeric fields
      if (key === 'total_xp' || key === 'login_streak' || key === 'failed_attempts') {
        aValue = Number(aValue) || 0;
        bValue = Number(bValue) || 0;
      }
      // Convert to lowercase for string comparison
      else if (typeof aValue === 'string') {
        aValue = aValue.toLowerCase();
      }
      if (typeof bValue === 'string' && key !== 'total_xp' && key !== 'login_streak' && key !== 'failed_attempts') {
        bValue = bValue.toLowerCase();
      }

      if (aValue < bValue) {
        return direction === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return direction === 'asc' ? 1 : -1;
      }
      return 0;
    });
  };

  // Handle column sort
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // View user details
  const handleView = (user) => {
    setSelectedUser(user);
    setShowViewModal(true);
  };

  // Check if form data has changed
  const hasFormChanged = () => {
    if (!originalData || Object.keys(originalData).length === 0) return false;
    
    return (
      formData.name !== originalData.name ||
      formData.email !== originalData.email ||
      formData.password !== '' ||
      formData.learning_level !== originalData.learning_level ||
      formData.total_xp !== originalData.total_xp ||
      formData.login_streak !== originalData.login_streak ||
      formData.subscriptionTier !== originalData.subscriptionTier ||
      formData.isActive !== originalData.isActive
    );
  };

  // Open edit modal
  const handleEdit = (user) => {
    setSelectedUser(user);
    const initialData = {
      name: user.name,
      email: user.email,
      password: '',
      learning_level: user.learning_level,
      total_xp: user.total_xp,
      login_streak: user.login_streak || 0,
      subscriptionTier: user.subscriptionTier || 'free',
      isActive: user.isActive
    };
    setFormData(initialData);
    setOriginalData(initialData);
    setErrors({});
    setPasswordValidation({
      minLength: false,
      hasUppercase: false,
      hasLowercase: false,
      hasNumber: false,
      hasSpecial: false
    });
    setShowEditModal(true);
  };

  // Handle unlock user account
  const handleUnlock = async (user) => {
    if (!window.confirm(`Are you sure you want to unlock ${user.name}'s account?`)) return;
    
    try {
      const response = await axios.post(
        'http://localhost/FYPs/backend/api/users.php',
        {
          action: 'unlock',
          userID: user.userID
        }
      );
      
      if (response.data.success) {
        alert('User account unlocked successfully');
        fetchUsers(); // Refresh the list
      }
    } catch (error) {
      console.error('Error unlocking user:', error);
      alert(error.response?.data?.error || 'Failed to unlock user');
    }
  };

  // Validation functions
  const validateEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const validatePassword = (password, isEdit = false) => {
    if (isEdit && !password) return true; // Allow empty password in edit mode
    if (password.length < 8) return false;
    // Must contain uppercase, lowercase, number, and special character
    const hasUppercase = /[A-Z]/.test(password);
    const hasLowercase = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);
    return hasUppercase && hasLowercase && hasNumber && hasSpecial;
  };

  const validateName = (name) => {
    // Minimum 2 characters, maximum 100 characters, only letters and spaces
    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) return false;
    const nameRegex = /^[a-zA-Z\s]+$/;
    return nameRegex.test(trimmedName);
  };

  const validateNumber = (value, min = 0, max = 999999) => {
    const num = Number(value);
    return !isNaN(num) && num >= min && num <= max && Number.isInteger(num);
  };

  // Validate all fields - Collect ALL errors
  const validateForm = (data, isEdit = false) => {
    const newErrors = {};

    // Name validation
    if (!data.name || !data.name.trim()) {
      newErrors.name = 'Name is required';
    } else if (data.name.trim().length < 2) {
      newErrors.name = 'Name must be at least 2 characters';
    } else if (data.name.trim().length > 100) {
      newErrors.name = 'Name must not exceed 100 characters';
    } else if (!/^[a-zA-Z\s]+$/.test(data.name.trim())) {
      newErrors.name = 'Name can only contain letters and spaces';
    }

    // Email validation
    if (!data.email || !data.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!validateEmail(data.email)) {
      newErrors.email = 'Please enter a valid email address';
    } else if (data.email.trim().length > 100) {
      newErrors.email = 'Email must not exceed 100 characters';
    }

    // Password validation
    if (!isEdit) {
      // For adding new user, password is required
      if (!data.password || !data.password.trim()) {
        newErrors.password = 'Password is required';
      } else if (data.password.length < 8) {
        newErrors.password = 'Password must be at least 8 characters';
      } else if (!validatePassword(data.password)) {
        newErrors.password = 'Password must be at least 8 characters and include upper, lower, number, and special character';
      }
    } else {
      // For editing, only validate if password is provided
      if (data.password && data.password.trim()) {
        if (data.password.length < 8) {
          newErrors.password = 'Password must be at least 8 characters';
        } else if (!validatePassword(data.password, true)) {
          newErrors.password = 'Password must be at least 8 characters and include upper, lower, number, and special character';
        }
      }
    }

    // XP validation
    if (!validateNumber(data.total_xp, 0, 999999)) {
      newErrors.total_xp = 'XP must be a whole number between 0 and 999,999';
    }

    // Login streak validation
    if (!validateNumber(data.login_streak, 0, 9999)) {
      newErrors.login_streak = 'Login streak must be a whole number between 0 and 9,999';
    }

    return newErrors;
  };

  // Open add modal
  const handleAdd = () => {
    setFormData({
      name: '',
      email: '',
      password: '',
      learning_level: null,
      total_xp: 0,
      login_streak: 0,
      subscriptionTier: 'free',
      isActive: 1
    });
    setErrors({});
    setPasswordValidation({
      minLength: false,
      hasUppercase: false,
      hasLowercase: false,
      hasNumber: false,
      hasSpecial: false
    });
    setShowAddModal(true);
  };

  // Handle form input change with validation
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    // Convert empty string to null for learning_level
    const finalValue = name === 'learning_level' && value === '' ? null : value;
    
    setFormData(prev => ({
      ...prev,
      [name]: finalValue
    }));

    // Real-time password validation
    if (name === 'password') {
      setPasswordValidation({
        minLength: value.length >= 8,
        hasUppercase: /[A-Z]/.test(value),
        hasLowercase: /[a-z]/.test(value),
        hasNumber: /[0-9]/.test(value),
        hasSpecial: /[^A-Za-z0-9]/.test(value)
      });
    }

    // Clear error for this field when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  // Add new user
  const handleAddUser = async (e) => {
    e.preventDefault();
    
    // Validate form
    const validationErrors = validateForm(formData, false);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      showToast('Please fix all validation errors', 'error');
      return;
    }

    try {
      await axios.post('http://localhost/FYPs/api/users.php', formData);
      showToast('User added successfully!', 'success');
      setShowAddModal(false);
      setErrors({});
      fetchUsers();
    } catch (error) {
      console.error('Error adding user:', error);
      const errorMsg = error.response?.data?.error || 'Failed to add user';
      
      // Handle duplicate email error
      if (errorMsg.includes('Email already exists')) {
        setErrors({ email: 'This email is already registered' });
        showToast('This email is already registered', 'error');
      } else {
        showToast(errorMsg, 'error');
      }
    }
  };

  // Update user
  const handleUpdateUser = async (e) => {
    e.preventDefault();
    
    // Validate form
    const validationErrors = validateForm(formData, true);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      showToast('Please fix all validation errors', 'error');
      return;
    }

    try {
      const updateData = { ...formData };
      if (!updateData.password || !updateData.password.trim()) {
        delete updateData.password; // Don't update password if empty
      }
      await axios.put(`http://localhost/FYPs/api/users/${selectedUser.userID}`, updateData);
      showToast('User updated successfully!', 'success');
      setShowEditModal(false);
      setErrors({});
      fetchUsers();
    } catch (error) {
      console.error('Error updating user:', error);
      const errorMsg = error.response?.data?.error || 'Failed to update user';
      
      // Handle duplicate email error
      if (errorMsg.includes('Email already exists')) {
        setErrors({ email: 'This email is already registered by another user' });
        showToast('This email is already registered by another user', 'error');
      } else {
        showToast(errorMsg, 'error');
      }
    }
  };

  // Activate/Deactivate user
  const handleToggleStatus = async (user, newStatus) => {
    try {
      await axios.patch(`http://localhost/FYPs/api/users/${user.userID}/status`, {
        isActive: newStatus
      });
      showToast(`User ${newStatus === 1 ? 'activated' : 'deactivated'} successfully!`, 'success');
      setShowConfirmModal(false);
      fetchUsers();
    } catch (error) {
      console.error('Error updating user status:', error);
      showToast('Failed to update user status', 'error');
    }
  };

  // Open confirm modal
  const openConfirmModal = (action, user) => {
    setConfirmAction(action);
    setSelectedUser(user);
    setShowConfirmModal(true);
  };

  // Handle confirm action
  const handleConfirm = () => {
    if (confirmAction.type === 'activate') {
      handleToggleStatus(selectedUser, 1);
    } else if (confirmAction.type === 'deactivate') {
      handleToggleStatus(selectedUser, 0);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-MY');
  };

  // Pagination calculations
  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedUsers = filteredUsers.slice(startIndex, endIndex);

  const handlePageChange = (page) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1); // Reset to first page when changing items per page
  };

  return (
    <div className="user-management">
      {/* Toast Notification */}
      {toast.show && (
        <div className={`toast-notification toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      <div className="filters-wrapper">
        <div className="search-filter-container">
          <div className="search-bar">
            <Search size={20} />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="status-filter">
            <label>Status:</label>
            <select 
              value={statusFilter} 
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Users</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
          <div className="range-filter">
            <label>Total XP:</label>
            <div className="range-inputs">
              <input
                type="number"
                placeholder="Min"
                value={xpRange.min}
                onChange={(e) => setXpRange({ ...xpRange, min: e.target.value })}
                min="0"
              />
              <span>-</span>
              <input
                type="number"
                placeholder="Max"
                value={xpRange.max}
                onChange={(e) => setXpRange({ ...xpRange, max: e.target.value })}
                min="0"
              />
            </div>
          </div>
          <button 
            className="btn-clear-filters" 
            onClick={handleClearFilters}
            title="Clear all filters"
          >
            <FilterX size={20} />
          </button>
          <button className="btn-add" onClick={handleAdd} title="Add New User">
            <Plus size={18} />
            Add User
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading">Loading users...</div>
      ) : (
        <div className="table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th onClick={() => handleSort('userID')} className="sortable">
                  User ID {sortConfig.key === 'userID' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('name')} className="sortable">
                  Name {sortConfig.key === 'name' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('email')} className="sortable">
                  Email {sortConfig.key === 'email' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('total_xp')} className="sortable">
                  Total XP {sortConfig.key === 'total_xp' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('learning_level')} className="sortable">
                  Learning Level {sortConfig.key === 'learning_level' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('createdAt')} className="sortable">
                  Joined {sortConfig.key === 'createdAt' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('subscriptionTier')} className="sortable">
                  Subscription {sortConfig.key === 'subscriptionTier' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('locked_until')} className="sortable">
                  Locked Until {sortConfig.key === 'locked_until' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '40px' }}>
                    No users found
                  </td>
                </tr>
              ) : (
                paginatedUsers.map(user => {
                  const isLocked = user.locked_until && new Date(user.locked_until) > new Date();
                  
                  return (
                  <tr key={user.userID}>
                    <td>{user.userID}</td>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>
                      <span className="xp-badge">{user.total_xp || 0} XP</span>
                    </td>
                    <td>{user.learning_level || 'N/A'}</td>
                    <td>{formatDate(user.createdAt)}</td>
                    <td>
                      <span className={`subscription-badge ${user.subscriptionTier || 'free'}`}>
                        {(user.subscriptionTier || 'free').toUpperCase()}
                      </span>
                    </td>
                    <td>
                      {isLocked ? (
                        <span className="locked-badge">{new Date(user.locked_until).toLocaleString()}</span>
                      ) : (
                        <span className="text-muted">N/A</span>
                      )}
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-view"
                          onClick={() => handleView(user)}
                          title="View Details"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          className="btn-icon btn-edit"
                          onClick={() => handleEdit(user)}
                          title="Edit User"
                        >
                          <Edit2 size={16} />
                        </button>
                        {isLocked && (
                          <button
                            className="btn-icon btn-unlock"
                            onClick={() => handleUnlock(user)}
                            title="Unlock Account"
                          >
                            <Unlock size={16} />
                          </button>
                        )}
                        {user.isActive ? (
                          <button
                            className="btn-icon btn-deactivate"
                            onClick={() => openConfirmModal({ type: 'deactivate' }, user)}
                            title="Deactivate User"
                          >
                            <UserX size={16} />
                          </button>
                        ) : (
                          <button
                            className="btn-icon btn-activate"
                            onClick={() => openConfirmModal({ type: 'activate' }, user)}
                            title="Activate User"
                          >
                            <UserCheck size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!loading && filteredUsers.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredUsers.length}
          itemsPerPage={itemsPerPage}
          onPageChange={handlePageChange}
          onItemsPerPageChange={handleItemsPerPageChange}
        />
      )}

      {/* View Modal */}
      {showViewModal && selectedUser && (
        <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="modal-content view-modal-clean" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header modal-header-blue">
              <h3>User Details</h3>
              <button className="close-btn close-btn-business" onClick={() => setShowViewModal(false)}>
                <X size={20} />
              </button>
            </div>
            
            <div className="modal-body view-modal-body">
              {/* Profile Picture Section */}
              <div className="view-profile-section">
                {selectedUser.profile_pic ? (
                  <div className="view-profile-picture">
                    <img 
                      src={`data:image/jpeg;base64,${selectedUser.profile_pic}`} 
                      alt="Profile"
                    />
                  </div>
                ) : (
                  <div className="view-profile-picture no-image">
                    <span>{selectedUser.name?.charAt(0)?.toUpperCase() || 'U'}</span>
                  </div>
                )}
                <div className="view-user-basic">
                  <h2>{selectedUser.name}</h2>
                  <p>{selectedUser.email}</p>
                </div>
              </div>

              {/* Information Sections */}
              <div className="view-section">
                <h4 className="view-section-title">Account Information</h4>
                <div className="view-info-grid">
                  <div className="view-info-item">
                    <span className="view-label">User ID</span>
                    <span className="view-value">{selectedUser.userID}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Name</span>
                    <span className="view-value">{selectedUser.name}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Email</span>
                    <span className="view-value">{selectedUser.email}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Google ID</span>
                    <span className="view-value">{selectedUser.google_id || 'N/A'}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Status</span>
                    <span className="view-value">{selectedUser.isActive ? 'Active' : 'Inactive'}</span>
                  </div>
                </div>
              </div>

              <div className="view-section">
                <h4 className="view-section-title">Learning Progress</h4>
                <div className="view-info-grid">
                  <div className="view-info-item">
                    <span className="view-label">Total XP</span>
                    <span className="view-value">{selectedUser.total_xp || 0}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Learning Level</span>
                    <span className="view-value">{selectedUser.learning_level || 'N/A'}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Login Streak</span>
                    <span className="view-value">{selectedUser.login_streak || 0} days</span>
                  </div>
                </div>
              </div>

              <div className="view-section">
                <h4 className="view-section-title">Security & Access</h4>
                <div className="view-info-grid">
                  <div className="view-info-item">
                    <span className="view-label">Failed Attempts</span>
                    <span className="view-value">{selectedUser.failed_attempts || 0}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Locked Until</span>
                    <span className="view-value">
                      {selectedUser.locked_until && new Date(selectedUser.locked_until) > new Date()
                        ? new Date(selectedUser.locked_until).toLocaleString()
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="view-section">
                <h4 className="view-section-title">Subscription</h4>
                <div className="view-info-grid">
                  <div className="view-info-item">
                    <span className="view-label">Subscription Tier</span>
                    <span className="view-value">{(selectedUser.subscriptionTier || 'free').toUpperCase()}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Subscription Ends At</span>
                    <span className="view-value">
                      {selectedUser.subscriptionEndsAt 
                        ? new Date(selectedUser.subscriptionEndsAt).toLocaleString()
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="view-section">
                <h4 className="view-section-title">Timestamps</h4>
                <div className="view-info-grid">
                  <div className="view-info-item">
                    <span className="view-label">Created At</span>
                    <span className="view-value">{new Date(selectedUser.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="view-info-item">
                    <span className="view-label">Last Login</span>
                    <span className="view-value">
                      {selectedUser.lastLogin 
                        ? new Date(selectedUser.lastLogin).toLocaleString()
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {showAddModal && (
        <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add New User</h3>
              <button className="close-btn" onClick={() => setShowAddModal(false)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleAddUser}>
              <div className="modal-body">
                {Object.keys(errors).length > 0 && (
                  <div className="error-summary">
                    <h4>⚠ Please fix the following errors:</h4>
                    <ul>
                      {Object.entries(errors).map(([key, message]) => (
                        <li key={key}>{message}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                <div className="form-group">
                  <label>Name *</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="Enter full name"
                    maxLength="100"
                    className={errors.name ? 'error' : ''}
                  />
                  {errors.name && <span className="error-message">{errors.name}</span>}
                </div>
                <div className="form-group">
                  <label>Email *</label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="user@example.com"
                    maxLength="100"
                    className={errors.email ? 'error' : ''}
                  />
                  {errors.email && <span className="error-message">{errors.email}</span>}
                </div>
                <div className="form-group">
                  <label>Password *</label>
                  <input
                    type="password"
                    name="password"
                    value={formData.password}
                    onChange={handleInputChange}
                    placeholder="At least 8 characters with letters & numbers"
                    maxLength="255"
                    className={errors.password ? 'error' : ''}
                  />
                  {errors.password && <span className="error-message">{errors.password}</span>}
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
                  <label>Learning Level</label>
                  <select
                    name="learning_level"
                    value={formData.learning_level || ''}
                    onChange={handleInputChange}
                  >
                    <option value="">Not Set (Needs Test)</option>
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Total XP</label>
                  <input
                    type="number"
                    name="total_xp"
                    value={formData.total_xp}
                    onChange={handleInputChange}
                    min="0"
                    max="999999"
                    readOnly
                    className={errors.total_xp ? 'error' : ''}
                  />
                  {errors.total_xp && <span className="error-message">{errors.total_xp}</span>}
                </div>
                <div className="form-group">
                  <label>Login Streak</label>
                  <input
                    type="number"
                    name="login_streak"
                    value={formData.login_streak}
                    onChange={handleInputChange}
                    min="0"
                    max="9999"
                    className={errors.login_streak ? 'error' : ''}
                  />
                  {errors.login_streak && <span className="error-message">{errors.login_streak}</span>}
                </div>
                <div className="form-group">
                  <label>Subscription Tier</label>
                  <select
                    name="subscriptionTier"
                    value={formData.subscriptionTier}
                    onChange={handleInputChange}
                  >
                    <option value="free">Free</option>
                    <option value="premium">Premium</option>
                    <option value="pro">Pro</option>
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="submit" className="btn-confirm">Add User</button>
                <button type="button" className="btn-cancel" onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {showEditModal && selectedUser && (
        <div className="modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Edit User</h3>
              <button className="close-btn" onClick={() => setShowEditModal(false)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleUpdateUser}>
              <div className="modal-body">
                {Object.keys(errors).length > 0 && (
                  <div className="error-summary">
                    <h4>⚠ Please fix the following errors:</h4>
                    <ul>
                      {Object.entries(errors).map(([key, message]) => (
                        <li key={key}>{message}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                <div className="form-group">
                  <label>Name *</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="Enter full name"
                    maxLength="100"
                    className={errors.name ? 'error' : ''}
                  />
                  {errors.name && <span className="error-message">{errors.name}</span>}
                </div>
                <div className="form-group">
                  <label>Email *</label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="user@example.com"
                    maxLength="100"
                    className={errors.email ? 'error' : ''}
                  />
                  {errors.email && <span className="error-message">{errors.email}</span>}
                </div>
                <div className="form-group">
                  <label>Password (leave blank to keep current)</label>
                  <input
                    type="password"
                    name="password"
                    value={formData.password}
                    onChange={handleInputChange}
                    placeholder="Enter new password or leave blank"
                    maxLength="255"
                    className={errors.password ? 'error' : ''}
                  />
                  {errors.password && <span className="error-message">{errors.password}</span>}
                  {formData.password && (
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
                  <small style={{ color: '#666', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                    Leave blank to keep current password
                  </small>
                </div>
                <div className="form-group">
                  <label>Learning Level</label>
                  <select
                    name="learning_level"
                    value={formData.learning_level || ''}
                    onChange={handleInputChange}
                  >
                    <option value="">Not Set (Needs Test)</option>
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Total XP</label>
                  <input
                    type="number"
                    name="total_xp"
                    value={formData.total_xp}
                    onChange={handleInputChange}
                    min="0"
                    max="999999"
                    className={errors.total_xp ? 'error' : ''}
                  />
                  {errors.total_xp && <span className="error-message">{errors.total_xp}</span>}
                </div>
                <div className="form-group">
                  <label>Login Streak</label>
                  <input
                    type="number"
                    name="login_streak"
                    value={formData.login_streak}
                    onChange={handleInputChange}
                    min="0"
                    max="9999"
                    className={errors.login_streak ? 'error' : ''}
                  />
                  {errors.login_streak && <span className="error-message">{errors.login_streak}</span>}
                </div>
                <div className="form-group">
                  <label>Subscription Tier</label>
                  <select
                    name="subscriptionTier"
                    value={formData.subscriptionTier}
                    onChange={handleInputChange}
                  >
                    <option value="free">Free</option>
                    <option value="premium">Premium</option>
                    <option value="pro">Pro</option>
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button 
                  type="submit" 
                  className="btn-confirm" 
                  disabled={!hasFormChanged()}
                >
                  Update User
                </button>
                <button type="button" className="btn-cancel" onClick={() => setShowEditModal(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Modal */}
      {showConfirmModal && selectedUser && confirmAction && (
        <div className="modal-overlay" onClick={() => setShowConfirmModal(false)}>
          <div className="modal-content confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className={`modal-header ${confirmAction.type === 'activate' ? 'confirm-activate' : 'confirm-deactivate'}`}>
              {confirmAction.type === 'activate' ? (
                <UserCheck size={28} />
              ) : (
                <UserX size={28} />
              )}
              <h3>{confirmAction.type === 'activate' ? 'Activate User' : 'Deactivate User'}</h3>
              <button className="close-btn" onClick={() => setShowConfirmModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body confirm-body">
              <div className="confirm-message">
                <p className="confirm-question">
                  {confirmAction.type === 'activate' 
                    ? 'Are you sure you want to activate this user account?' 
                    : 'Are you sure you want to deactivate this user account?'}
                </p>
                <div className="confirm-user-info">
                  <div className="info-row">
                    <strong>User:</strong>
                    <span>{selectedUser.name}</span>
                  </div>
                  <div className="info-row">
                    <strong>Email:</strong>
                    <span>{selectedUser.email}</span>
                  </div>
                  <div className="info-row">
                    <strong>Current Status:</strong>
                    <span className={`status-badge ${selectedUser.isActive ? 'active' : 'inactive'}`}>
                      {selectedUser.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>
                {confirmAction.type === 'activate' ? (
                  <div className="confirm-note activate-note">
                    <strong>✓ Note:</strong> This user will be able to login and access the system.
                  </div>
                ) : (
                  <div className="confirm-note deactivate-note">
                    <strong>⚠ Warning:</strong> This user will not be able to login until reactivated.
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button 
                className={`btn-confirm ${confirmAction.type === 'deactivate' ? 'btn-danger' : ''}`}
                onClick={handleConfirm}
              >
                {confirmAction.type === 'activate' ? (
                  <>
                    <UserCheck size={18} />
                    Yes, Activate User
                  </>
                ) : (
                  <>
                    <UserX size={18} />
                    Yes, Deactivate User
                  </>
                )}
              </button>
              <button className="btn-cancel" onClick={() => setShowConfirmModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserManagement;





