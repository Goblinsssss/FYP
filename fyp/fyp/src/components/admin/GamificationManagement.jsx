import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import { 
  Search, Plus, Edit2, Trash2, X, Eye, Trophy, FilterX
} from 'lucide-react';
import Pagination from '../shared/Pagination';
import '../../styles/ContentManagement.css';

const GamificationManagement = ({ onSessionExpired }) => {
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filteredAchievements, setFilteredAchievements] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [xpRange, setXpRange] = useState({ min: '', max: '' });
  const [sortConfig, setSortConfig] = useState({ key: 'achievementID', direction: 'asc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Modal states
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedAchievement, setSelectedAchievement] = useState(null);

  // Form states for Add/Edit
  const [formData, setFormData] = useState({
    requirement: '',
    description: '',
    xpReward: 0,
    badgeIcon: '',
    badgeFile: null
  });

  // Validation errors state
  const [errors, setErrors] = useState({});

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Handle session expired - redirect to login
  const handleSessionExpired = useCallback(() => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    alert('Your session has expired or you are not logged in as admin. Please log in again.');
    if (onSessionExpired) {
      onSessionExpired();
    }
  }, [onSessionExpired]);

  // Check if user session is valid
  const checkSession = useCallback(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    
    if (!userStr || !token) {
      console.error('Session check failed: Missing user or token');
      handleSessionExpired();
      return false;
    }
    
    const user = JSON.parse(userStr);
    
    if (!user.role || (user.role !== 'admin' && user.role !== 'super_admin')) {
      console.error('Session check failed: User role is not admin');
      handleSessionExpired();
      return false;
    }
    
    return true;
  }, [handleSessionExpired]);

  // Get logged-in admin ID from localStorage
  const getAdminID = useCallback(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    
    if (!userStr || !token) {
      handleSessionExpired();
      return null;
    }
    
    const user = JSON.parse(userStr);
    
    if (!user.role || (user.role !== 'admin' && user.role !== 'super_admin')) {
      handleSessionExpired();
      return null;
    }
    
    const adminID = user.id || user.adminID || null;
    
    if (!adminID) {
      handleSessionExpired();
      return null;
    }
    
    return adminID;
  }, [handleSessionExpired]);

  // Check session on component mount
  useEffect(() => {
    const isValid = checkSession();
    if (!isValid) {
      return;
    }
    
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response && (error.response.status === 401 || error.response.status === 403)) {
          handleSessionExpired();
        }
        return Promise.reject(error);
      }
    );

    fetchAchievements();

    return () => {
      axios.interceptors.response.eject(interceptor);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchAchievements = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_BASE_URL}/achievements.php`);
      
      console.log('✅ Achievements API Response:', response.data);
      console.log('Number of achievements:', response.data?.length || 0);
      
      const achievementsData = Array.isArray(response.data) ? response.data : [];
      
      // Check if response is empty array
      if (achievementsData.length === 0) {
        console.log('ℹ️ No achievements in database yet. Table is empty.');
        showToast('No achievements found. Click "Add Achievement" to create one.', 'info');
      }
      
      setAchievements(achievementsData);
      setLoading(false);
    } catch (error) {
      console.error('❌ Error fetching achievements:', error);
      showToast('Failed to load gamification', 'error');
      console.error('Error details:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status
      });
      
      let errorMessage = 'Failed to load achievements';
      
      if (error.response) {
        // Server responded with error
        errorMessage = error.response.data?.error || `Server error: ${error.response.status}`;
      } else if (error.request) {
        // Request made but no response
        errorMessage = 'Failed to load gamification';
      } else {
        // Error in request setup
        errorMessage = error.message;
      }
      
      showToast(errorMessage, 'error');
      setLoading(false);
      
      // Set empty array so table still renders
      setAchievements([]);
    }
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSearchTerm('');
    setXpRange({ min: '', max: '' });
  };

  // Search and filter
  useEffect(() => {
    let filtered = achievements.filter(achievement => {
      const matchesSearch = 
        achievement.requirement.toLowerCase().includes(searchTerm.toLowerCase()) ||
        achievement.description.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesXP = 
        (xpRange.min === '' || achievement.xpReward >= parseInt(xpRange.min)) &&
        (xpRange.max === '' || achievement.xpReward <= parseInt(xpRange.max));
      
      return matchesSearch && matchesXP;
    });
    
    // Apply sorting
    filtered = sortData(filtered, sortConfig.key, sortConfig.direction);
    setFilteredAchievements(filtered);
    setCurrentPage(1);
  }, [searchTerm, xpRange, achievements, sortConfig]);

  // Sorting function
  const sortData = (data, key, direction) => {
    return [...data].sort((a, b) => {
      let aValue = a[key];
      let bValue = b[key];

      if (aValue === null || aValue === undefined) aValue = '';
      if (bValue === null || bValue === undefined) bValue = '';

      if (typeof aValue === 'string') aValue = aValue.toLowerCase();
      if (typeof bValue === 'string') bValue = bValue.toLowerCase();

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

  // View achievement details
  const handleView = (achievement) => {
    setSelectedAchievement(achievement);
    setShowViewModal(true);
  };

  // Open edit modal
  const handleEdit = (achievement) => {
    setSelectedAchievement(achievement);
    setFormData({
      requirement: achievement.requirement,
      description: achievement.description,
      xpReward: achievement.xpReward,
      badgeIcon: achievement.badgeIcon,
      badgeFile: null
    });
    setErrors({});
    setShowEditModal(true);
  };

  // Open add modal
  const handleAdd = () => {
    setFormData({
      requirement: '',
      description: '',
      xpReward: 0,
      badgeIcon: '',
      badgeFile: null
    });
    setErrors({});
    setShowAddModal(true);
  };

  // Handle form input change
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  // Handle file input change
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Validate file type
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/svg+xml', 'image/webp'];
      if (!allowedTypes.includes(file.type)) {
        showToast('Please select a valid image file (JPEG, PNG, GIF, SVG, WebP)', 'error');
        e.target.value = '';
        return;
      }
      
      // Validate file size (5MB)
      if (file.size > 5 * 1024 * 1024) {
        showToast('File size must be less than 5MB', 'error');
        e.target.value = '';
        return;
      }
      
      setFormData(prev => ({
        ...prev,
        badgeFile: file,
        badgeIcon: file.name
      }));
      
      if (errors.badgeIcon) {
        setErrors(prev => ({ ...prev, badgeIcon: '' }));
      }
    }
  };

  // Validation
  const validateForm = (isEdit = false) => {
    const newErrors = {};
    
    if (!formData.requirement.trim()) {
      newErrors.requirement = 'Requirement is required';
    } else {
      // Check for duplicate requirement
      const trimmedRequirement = formData.requirement.trim().toLowerCase();
      const duplicate = achievements.find(ach => {
        const isDuplicate = ach.requirement.toLowerCase() === trimmedRequirement;
        // For edit mode, exclude current achievement from duplicate check
        if (isEdit && selectedAchievement) {
          return isDuplicate && ach.achievementID !== selectedAchievement.achievementID;
        }
        return isDuplicate;
      });
      
      if (duplicate) {
        newErrors.requirement = 'This requirement already exists';
      }
    }
    
    if (!formData.description.trim()) {
      newErrors.description = 'Description is required';
    }
    
    const xp = parseInt(formData.xpReward);
    if (isNaN(xp) || xp < 1) {
      newErrors.xpReward = 'XP Reward must be at least 1';
    }
    
    // For add: file is required, for edit: file is optional
    if (!isEdit && !formData.badgeFile) {
      newErrors.badgeIcon = 'Badge icon file is required';
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Save new achievement
  const handleSaveNew = async () => {
    if (!validateForm(false)) {
      showToast('Please fix all validation errors', 'error');
      return;
    }

    const adminID = getAdminID();
    if (!adminID) {
      return;
    }

    try {
      // Create FormData for file upload
      const formDataToSend = new FormData();
      formDataToSend.append('requirement', formData.requirement);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('xpReward', formData.xpReward);
      formDataToSend.append('adminID', adminID);
      
      if (formData.badgeFile) {
        formDataToSend.append('badgeIcon', formData.badgeFile);
      }

      await axios.post(`${API_BASE_URL}/upload-achievement`, formDataToSend, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      
      showToast('Achievement created successfully!', 'success');
      setShowAddModal(false);
      fetchAchievements();
    } catch (error) {
      console.error('Error creating achievement:', error);
      const errorMessage = error.response?.data?.error || 'Failed to create achievement';
      showToast(errorMessage, 'error');
    }
  };

  // Save edited achievement
  const handleSaveEdit = async () => {
    if (!validateForm(true)) {
      showToast('Please fix all validation errors', 'error');
      return;
    }

    const adminID = getAdminID();
    if (!adminID) {
      return;
    }

    try {
      // Create FormData for file upload
      const formDataToSend = new FormData();
      formDataToSend.append('requirement', formData.requirement);
      formDataToSend.append('description', formData.description);
      formDataToSend.append('xpReward', formData.xpReward);
      formDataToSend.append('adminID', adminID);
      
      // Only append file if a new one is selected
      if (formData.badgeFile) {
        formDataToSend.append('badgeIcon', formData.badgeFile);
      }

      await axios.put(`${API_BASE_URL}/upload-achievement?achievementID=${selectedAchievement.achievementID}`, formDataToSend, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      
      showToast('Achievement updated successfully!', 'success');
      setShowEditModal(false);
      fetchAchievements();
    } catch (error) {
      console.error('Error updating achievement:', error);
      const errorMessage = error.response?.data?.error || 'Failed to update achievement';
      showToast(errorMessage, 'error');
    }
  };

  // Delete achievement
  const handleDelete = async () => {
    try {
      await axios.delete(`${API_BASE_URL}/achievements.php?achievementID=${selectedAchievement.achievementID}`);
      
      showToast('Achievement deleted successfully!', 'success');
      setShowDeleteModal(false);
      fetchAchievements();
    } catch (error) {
      console.error('Error deleting achievement:', error);
      const errorMessage = error.response?.data?.error || 'Failed to delete achievement';
      showToast(errorMessage, 'error');
    }
  };

  // Pagination calculations
  const totalPages = Math.ceil(filteredAchievements.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedAchievements = filteredAchievements.slice(startIndex, endIndex);

  const handlePageChange = (page) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };

  return (
    <div className="content-management">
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
              placeholder="Search achievements..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="range-filter">
            <label>XP Reward:</label>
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
          <button className="btn-add" onClick={handleAdd} title="Add New Achievement">
            <Plus size={18} />
            Add Achievement
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading">Loading achievements...</div>
      ) : (
        <div className="table-container">
          <table className="contents-table">
            <thead>
              <tr>
                <th onClick={() => handleSort('achievementID')} className="sortable">
                  ID {sortConfig.key === 'achievementID' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('requirement')} className="sortable">
                  Requirement {sortConfig.key === 'requirement' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('description')} className="sortable">
                  Description {sortConfig.key === 'description' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('xpReward')} className="sortable">
                  XP Reward {sortConfig.key === 'xpReward' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th>Badge</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedAchievements.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '40px' }}>
                    No achievements found
                  </td>
                </tr>
              ) : (
                paginatedAchievements.map(achievement => (
                  <tr key={achievement.achievementID}>
                    <td>{achievement.achievementID}</td>
                    <td>{achievement.requirement}</td>
                    <td>{achievement.description}</td>
                    <td>{achievement.xpReward} XP</td>
                    <td style={{ textAlign: 'center' }}>
                      <img 
                        src={`http://localhost/backend/${achievement.badgeIcon}`} 
                        alt="Badge" 
                        style={{ width: '40px', height: '40px', objectFit: 'contain' }}
                        onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'block'; }}
                      />
                      <span style={{ fontSize: '24px', display: 'none' }}>🏆</span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-view"
                          onClick={() => handleView(achievement)}
                          title="View Details"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          className="btn-icon btn-edit"
                          onClick={() => handleEdit(achievement)}
                          title="Edit Achievement"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          className="btn-icon btn-delete"
                          onClick={() => {
                            setSelectedAchievement(achievement);
                            setShowDeleteModal(true);
                          }}
                          title="Delete Achievement"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!loading && filteredAchievements.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredAchievements.length}
          itemsPerPage={itemsPerPage}
          onPageChange={handlePageChange}
          onItemsPerPageChange={handleItemsPerPageChange}
        />
      )}

      {/* View Modal */}
      {showViewModal && selectedAchievement && (
        <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Achievement Details</h3>
              <button className="close-btn" onClick={() => setShowViewModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <strong>Achievement ID:</strong>
                <span>{selectedAchievement.achievementID}</span>
              </div>
              <div className="detail-row">
                <strong>Requirement:</strong>
                <span>{selectedAchievement.requirement}</span>
              </div>
              <div className="detail-row">
                <strong>Description:</strong>
                <span>{selectedAchievement.description}</span>
              </div>
              <div className="detail-row">
                <strong>XP Reward:</strong>
                <span>{selectedAchievement.xpReward} XP</span>
              </div>
              <div className="detail-row">
                <strong>Badge Icon:</strong>
                <span>
                  <img 
                    src={`http://localhost/backend/${selectedAchievement.badgeIcon}`} 
                    alt="Badge" 
                    style={{ width: '64px', height: '64px', objectFit: 'contain' }}
                    onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'inline'; }}
                  />
                  <span style={{ fontSize: '32px', display: 'none' }}>🏆</span>
                </span>
              </div>
              <div className="detail-row">
                <strong>Admin ID:</strong>
                <span>{selectedAchievement.adminID}</span>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setShowViewModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal - Continue in next part... */}
      
      {/* Add Modal */}
      {showAddModal && (
        <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add New Achievement</h3>
              <button className="close-btn" onClick={() => setShowAddModal(false)}>
                <X size={24} />
              </button>
            </div>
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
                <label>Requirement *</label>
                <input
                  type="text"
                  name="requirement"
                  value={formData.requirement}
                  onChange={handleInputChange}
                  placeholder="E.g., Complete 10 exercises"
                  className={errors.requirement ? 'error' : ''}
                />
                {errors.requirement && <span className="error-message">{errors.requirement}</span>}
              </div>

              <div className="form-group">
                <label>Description *</label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  placeholder="Describe the achievement"
                  rows="3"
                  className={errors.description ? 'error' : ''}
                />
                {errors.description && <span className="error-message">{errors.description}</span>}
              </div>

              <div className="form-group">
                <label>XP Reward *</label>
                <input
                  type="number"
                  name="xpReward"
                  value={formData.xpReward}
                  onChange={handleInputChange}
                  placeholder="50"
                  min="0"
                  className={errors.xpReward ? 'error' : ''}
                />
                {errors.xpReward && <span className="error-message">{errors.xpReward}</span>}
              </div>

              <div className="form-group">
                <label>Badge Icon *</label>
                <input
                  type="file"
                  name="badgeIcon"
                  onChange={handleFileChange}
                  accept="image/*"
                  className={errors.badgeIcon ? 'error' : ''}
                />
                {formData.badgeIcon && (
                  <small style={{ color: '#666', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                    Selected: {formData.badgeIcon}
                  </small>
                )}
                {errors.badgeIcon && <span className="error-message">{errors.badgeIcon}</span>}
                <small style={{ color: '#666', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                  Upload badge image (JPEG, PNG, GIF, SVG, WebP - Max 5MB)
                </small>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setShowAddModal(false)}>
                Cancel
              </button>
              <button className="btn-confirm" onClick={handleSaveNew}>
                Create Achievement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && selectedAchievement && (
        <div className="modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Edit Achievement</h3>
              <button className="close-btn" onClick={() => setShowEditModal(false)}>
                <X size={24} />
              </button>
            </div>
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
                <label>Requirement *</label>
                <input
                  type="text"
                  name="requirement"
                  value={formData.requirement}
                  onChange={handleInputChange}
                  placeholder="E.g., Complete 10 exercises"
                  className={errors.requirement ? 'error' : ''}
                />
                {errors.requirement && <span className="error-message">{errors.requirement}</span>}
              </div>

              <div className="form-group">
                <label>Description *</label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  placeholder="Describe the achievement"
                  rows="3"
                  className={errors.description ? 'error' : ''}
                />
                {errors.description && <span className="error-message">{errors.description}</span>}
              </div>

              <div className="form-group">
                <label>XP Reward *</label>
                <input
                  type="number"
                  name="xpReward"
                  value={formData.xpReward}
                  onChange={handleInputChange}
                  placeholder="50"
                  min="0"
                  className={errors.xpReward ? 'error' : ''}
                />
                {errors.xpReward && <span className="error-message">{errors.xpReward}</span>}
              </div>

              <div className="form-group">
                <label>Badge Icon</label>
                {selectedAchievement && selectedAchievement.badgeIcon && (
                  <div style={{ marginBottom: '8px' }}>
                    <small style={{ color: '#666', fontSize: '12px' }}>Current: </small>
                    <img 
                      src={`http://localhost/backend/${selectedAchievement.badgeIcon}`} 
                      alt="Current badge" 
                      style={{ width: '50px', height: '50px', objectFit: 'contain', marginLeft: '8px' }}
                    />
                  </div>
                )}
                <input
                  type="file"
                  name="badgeIcon"
                  onChange={handleFileChange}
                  accept="image/*"
                  className={errors.badgeIcon ? 'error' : ''}
                />
                {formData.badgeFile && (
                  <small style={{ color: '#666', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                    New file selected: {formData.badgeIcon}
                  </small>
                )}
                {errors.badgeIcon && <span className="error-message">{errors.badgeIcon}</span>}
                <small style={{ color: '#666', fontSize: '12px', marginTop: '4px', display: 'block' }}>
                  Upload new badge image to replace current (JPEG, PNG, GIF, SVG, WebP - Max 5MB)
                </small>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setShowEditModal(false)}>
                Cancel
              </button>
              <button className="btn-confirm" onClick={handleSaveEdit}>
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && selectedAchievement && (
        <div className="modal-overlay" onClick={() => setShowDeleteModal(false)}>
          <div className="modal-content confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header confirm-deactivate">
              <Trash2 size={28} />
              <h3>Delete Achievement</h3>
              <button className="close-btn" onClick={() => setShowDeleteModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body confirm-body">
              <div className="confirm-message">
                <p className="confirm-question">
                  Are you sure you want to delete this achievement?
                </p>
                <div className="confirm-user-info">
                  <div className="info-row">
                    <strong>Achievement ID:</strong>
                    <span>{selectedAchievement.achievementID}</span>
                  </div>
                  <div className="info-row">
                    <strong>Requirement:</strong>
                    <span>{selectedAchievement.requirement}</span>
                  </div>
                </div>
                <div className="confirm-note deactivate-note">
                  <strong>⚠ Warning:</strong> This action cannot be undone.
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-confirm btn-danger" onClick={handleDelete}>
                <Trash2 size={18} />
                Yes, Delete
              </button>
              <button className="btn-cancel" onClick={() => setShowDeleteModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GamificationManagement;





