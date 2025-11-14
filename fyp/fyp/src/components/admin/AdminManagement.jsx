import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  Edit,
  Archive,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  X,
  FilterX
} from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/AdminManagement.css';

const AdminManagement = ({ onSessionExpired }) => {
  const [admins, setAdmins] = useState([]);
  const [filteredAdmins, setFilteredAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  
  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create', 'edit', or 'view'
  const [selectedAdmin, setSelectedAdmin] = useState(null);
  
  // Form state
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: 'admin',
    password: ''
  });
  
  const [showPassword, setShowPassword] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
  const userRole = storedUser.role || 'admin';

  // Check if user is super_admin
  const isSuperAdmin = userRole === 'super_admin';

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    if (!isSuperAdmin) {
      showToast('Access denied. Super admin privileges required.', 'error');
      return;
    }
    fetchAdmins();
  }, []);

  useEffect(() => {
    filterAdmins();
  }, [admins, searchQuery, roleFilter, statusFilter]);

  const fetchAdmins = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const url = `${API_BASE_URL}/admins.php?include_archived=true`;
      
      const response = await axios.get(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.data.success) {
        setAdmins(response.data.admins);
      } else {
        showToast(response.data.error || 'Failed to load admins', 'error');
      }
    } catch (error) {
      console.error('Error fetching admins:', error);
      if (error.response?.status === 401) {
        onSessionExpired();
      } else if (error.response?.status === 403) {
        showToast('Access denied. Super admin privileges required.', 'error');
      } else {
        showToast('Failed to load admins', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const filterAdmins = () => {
    let filtered = [...admins];

    // Status filter
    if (statusFilter === 'active') {
      filtered = filtered.filter(admin => admin.isArchive === 0 || admin.isArchive === '0' || admin.isArchive === false || admin.isArchive === null);
    } else if (statusFilter === 'archived') {
      filtered = filtered.filter(admin => admin.isArchive === 1 || admin.isArchive === '1' || admin.isArchive === true);
    }
    // 'all' shows everything

    // Search filter
    if (searchQuery) {
      filtered = filtered.filter(admin =>
        admin.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        admin.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        admin.adminID.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    // Role filter
    if (roleFilter !== 'all') {
      filtered = filtered.filter(admin => admin.role === roleFilter);
    }

    setFilteredAdmins(filtered);
  };

  const openCreateModal = () => {
    setModalMode('create');
    setFormData({
      name: '',
      email: '',
      role: 'admin',
      password: ''
    });
    setSelectedAdmin(null);
    setShowModal(true);
  };

  const openEditModal = (admin) => {
    setModalMode('edit');
    setFormData({
      name: admin.name,
      email: admin.email,
      role: admin.role,
      password: '' // Don't pre-fill password
    });
    setSelectedAdmin(admin);
    setShowModal(true);
  };

  const openViewModal = (admin) => {
    setModalMode('view');
    setSelectedAdmin(admin);
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validation
    if (!formData.name || !formData.email) {
      showToast('Name and email are required', 'error');
      return;
    }

    if (modalMode === 'create' && !formData.password) {
      showToast('Password is required', 'error');
      return;
    }

    if (formData.password && formData.password.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }

    try {
      const token = localStorage.getItem('token');
      
      if (modalMode === 'create') {
        const response = await axios.post(
          `${API_BASE_URL}/admins.php?action=create`,
          formData,
          { headers: { 'Authorization': `Bearer ${token}` } }
        );

        if (response.data.success) {
          showToast('Admin created successfully!', 'success');
          fetchAdmins();
          setShowModal(false);
        }
      } else {
        const updateData = {
          adminID: selectedAdmin.adminID,
          ...formData
        };
        
        // Remove password if not changed
        if (!formData.password) {
          delete updateData.password;
        }

        const response = await axios.put(
          `${API_BASE_URL}/admins.php?action=update`,
          updateData,
          { headers: { 'Authorization': `Bearer ${token}` } }
        );

        if (response.data.success) {
          showToast('Admin updated successfully!', 'success');
          fetchAdmins();
          setShowModal(false);
        }
      }
    } catch (error) {
      console.error('Error saving admin:', error);
      showToast(error.response?.data?.error || 'Failed to save admin', 'error');
    }
  };

  const handleArchive = async (admin, archive = true) => {
    const action = archive ? 'archive' : 'restore';
    const confirmMsg = archive
      ? `Are you sure you want to archive ${admin.name}?`
      : `Are you sure you want to restore ${admin.name}?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      const token = localStorage.getItem('token');
      const response = await axios.post(
        `${API_BASE_URL}/admins.php?action=archive`,
        {
          adminID: admin.adminID,
          archive: archive
        },
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (response.data.success) {
        showToast(response.data.message, 'success');
        fetchAdmins();
      }
    } catch (error) {
      console.error('Error archiving admin:', error);
      showToast(error.response?.data?.error || `Failed to ${action} admin`, 'error');
    }
  };

  const handleUnlock = async (admin) => {
    if (!window.confirm(`Are you sure you want to unlock ${admin.name}'s account?`)) return;

    try {
      const token = localStorage.getItem('token');
      const response = await axios.post(
        `${API_BASE_URL}/admins.php?action=reset-password`,
        {
          adminID: admin.adminID,
          newPassword: null, // Just clear lockout, don't change password
          clearLockoutOnly: true
        },
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (response.data.success) {
        showToast('Admin account unlocked successfully', 'success');
        fetchAdmins();
      }
    } catch (error) {
      console.error('Error unlocking admin:', error);
      showToast(error.response?.data?.error || 'Failed to unlock admin', 'error');
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="admin-management">
        <div className="access-denied">
          <Shield size={64} />
          <h2>Access Denied</h2>
          <p>Super admin privileges required to access this page.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="admin-management">
        <div className="loading">Loading admins...</div>
      </div>
    );
  }

  return (
    <div className="admin-management">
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
              placeholder="Search by name, email, or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="status-filter">
            <label>Role:</label>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="all">All Roles</option>
              <option value="super_admin">Super Admin</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="status-filter">
            <label>Status:</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="active">Active Only</option>
              <option value="archived">Archived Only</option>
            </select>
          </div>
          <button
            className="btn-clear-filters"
            onClick={() => {
              setSearchQuery('');
              setRoleFilter('all');
              setStatusFilter('active');
            }}
            title="Clear all filters"
          >
            <FilterX size={20} />
          </button>
        </div>
        <button className="btn-add" onClick={openCreateModal}>
          <Plus size={20} />
          Add Admin
        </button>
      </div>

      {/* Admins Table */}
      <div className="table-container">
        {filteredAdmins.length === 0 ? (
          <div className="empty-state">
            <Users size={48} />
            <p>No admins found</p>
          </div>
        ) : (
          <table className="admins-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Created</th>
                <th>Last Login</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAdmins.map((admin) => {
                const isLocked = admin.locked_until && new Date(admin.locked_until) > new Date();
                const isCurrent = admin.adminID === storedUser.id;
                
                return (
                  <tr key={admin.adminID} className={admin.isArchive ? 'archived' : ''}>
                    <td>{admin.adminID}</td>
                    <td>{admin.name}</td>
                    <td>{admin.email}</td>
                    <td>
                      {admin.role === 'super_admin' ? (
                        <span className="status-badge active">
                          <ShieldCheck size={14} /> Super Admin
                        </span>
                      ) : (
                        <span className="status-badge admin">
                          <Shield size={14} /> Admin
                        </span>
                      )}
                    </td>
                    <td>
                      {(admin.isArchive === 1 || admin.isArchive === '1' || admin.isArchive === true) ? (
                        <span className="status-badge archived">
                          <Archive size={14} /> Archived
                        </span>
                      ) : isLocked ? (
                        <span className="status-badge locked">
                          <Lock size={14} /> Locked
                        </span>
                      ) : (
                        <span className="status-badge active">
                          <Unlock size={14} /> Active
                        </span>
                      )}
                    </td>
                    <td>{new Date(admin.createdAt).toLocaleDateString()}</td>
                    <td>{admin.lastLogin ? new Date(admin.lastLogin).toLocaleString() : 'N/A'}</td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-view"
                          onClick={() => openViewModal(admin)}
                          title="View Details"
                        >
                          <Eye size={16} />
                        </button>
                        {(admin.isArchive === 0 || admin.isArchive === '0' || admin.isArchive === false || !admin.isArchive) ? (
                          <>
                            <button
                              className="btn-icon btn-edit"
                              onClick={() => openEditModal(admin)}
                              title="Edit Admin"
                            >
                              <Edit size={16} />
                            </button>
                            {isLocked && (
                              <button
                                className="btn-icon btn-unlock"
                                onClick={() => handleUnlock(admin)}
                                title="Unlock Account"
                              >
                                <Unlock size={16} />
                              </button>
                            )}
                            {!isCurrent && (
                              <button
                                className="btn-icon btn-archive"
                                onClick={() => handleArchive(admin, true)}
                                title="Archive Admin"
                              >
                                <Archive size={16} />
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            className="btn-icon btn-restore"
                            onClick={() => handleArchive(admin, false)}
                            title="Restore Admin"
                          >
                            <RefreshCw size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {modalMode === 'create' ? 'Create New Admin' : modalMode === 'view' ? 'Admin Details' : 'Edit Admin'}
              </h3>
              <button className="close-btn" onClick={() => setShowModal(false)}>
                <X size={20} />
              </button>
            </div>
            
            {modalMode === 'view' ? (
              <>
                <div className="modal-body">
                  <div className="detail-row">
                    <strong>Admin ID:</strong>
                    <span>{selectedAdmin.adminID}</span>
                  </div>
                  <div className="detail-row">
                    <strong>Name:</strong>
                    <span>{selectedAdmin.name}</span>
                  </div>
                  <div className="detail-row">
                    <strong>Email:</strong>
                    <span>{selectedAdmin.email}</span>
                  </div>
                  <div className="detail-row">
                    <strong>Role:</strong>
                    <span>
                      {selectedAdmin.role === 'super_admin' ? (
                        <span className="status-badge active">
                          <ShieldCheck size={14} /> Super Admin
                        </span>
                      ) : (
                        <span className="status-badge admin">
                          <Shield size={14} /> Admin
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="detail-row">
                    <strong>Status:</strong>
                    <span>
                      {selectedAdmin.isArchive ? (
                        <span className="status-badge archived">
                          <Archive size={14} /> Archived
                        </span>
                      ) : (selectedAdmin.locked_until && new Date(selectedAdmin.locked_until) > new Date()) ? (
                        <span className="status-badge locked">
                          <Lock size={14} /> Locked
                        </span>
                      ) : (
                        <span className="status-badge active">
                          <Unlock size={14} /> Active
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="detail-row">
                    <strong>Created:</strong>
                    <span>{new Date(selectedAdmin.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="detail-row">
                    <strong>Last Login:</strong>
                    <span>{selectedAdmin.lastLogin ? new Date(selectedAdmin.lastLogin).toLocaleString() : 'Never'}</span>
                  </div>
                  {selectedAdmin.locked_until && new Date(selectedAdmin.locked_until) > new Date() && (
                    <div className="detail-row">
                      <strong>Locked Until:</strong>
                      <span className="text-danger">{new Date(selectedAdmin.locked_until).toLocaleString()}</span>
                    </div>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn-cancel" onClick={() => setShowModal(false)}>
                    Close
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={handleSubmit}>
                <div className="modal-body">
                  <div className="form-group">
                    <label>Name *</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Enter admin name"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Email *</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="Enter email address"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Role *</label>
                    <select
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    >
                      <option value="admin">Admin (Read-only)</option>
                      <option value="super_admin">Super Admin (Full Access)</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label>
                      Password {modalMode === 'create' ? '*' : '(Leave blank to keep current)'}
                    </label>
                    <div className="password-input-wrapper">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Enter password (min 8 characters)"
                        required={modalMode === 'create'}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <div className="role-info">
                    <p><strong>Role Permissions:</strong></p>
                    <ul>
                      <li><strong>Super Admin:</strong> Full CRUD access, can manage admins, immune to lockout</li>
                      <li><strong>Admin:</strong> Read-only access, cannot edit/archive, subject to lockout</li>
                    </ul>
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn-cancel" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-confirm">
                    {modalMode === 'create' ? 'Create Admin' : 'Update Admin'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminManagement;
