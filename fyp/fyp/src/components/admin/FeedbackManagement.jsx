import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import { 
  Search, Eye, Trash2, X, MessageSquare, FilterX
} from 'lucide-react';
import Pagination from '../shared/Pagination';
import '../../styles/ContentManagement.css';

const FeedbackManagement = ({ onSessionExpired }) => {
  const [feedbacks, setFeedbacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filteredFeedbacks, setFilteredFeedbacks] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortConfig, setSortConfig] = useState({ key: 'submittedDate', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Modal states
  const [showViewModal, setShowViewModal] = useState(false);
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedFeedback, setSelectedFeedback] = useState(null);

  // Form state for reply
  const [replyText, setReplyText] = useState('');
  const [replyErrors, setReplyErrors] = useState({});

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Check session
  const checkSession = useCallback(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    
    if (!userStr || !token) {
      if (onSessionExpired) onSessionExpired();
      return false;
    }
    
    const user = JSON.parse(userStr);
    if (!user.role || (user.role !== 'admin' && user.role !== 'super_admin')) {
      if (onSessionExpired) onSessionExpired();
      return false;
    }
    
    return true;
  }, [onSessionExpired]);

  // Get admin ID from session
  const getAdminID = useCallback(() => {
    const userStr = localStorage.getItem('user');
    if (!userStr) return null;
    const user = JSON.parse(userStr);
    return user.id;
  }, []);

  // Fetch feedbacks
  useEffect(() => {
    if (checkSession()) {
      fetchFeedbacks();
    }
  }, [checkSession]);

  const fetchFeedbacks = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_BASE_URL}/feedback.php`);
      console.log('Fetched feedbacks:', response.data);
      setFeedbacks(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Error fetching feedbacks:', error);
      showToast('Failed to load feedbacks', 'error');
      setFeedbacks([]);
    } finally {
      setLoading(false);
    }
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSearchTerm('');
    setFilterStatus('all');
  };

  // Search and filter
  useEffect(() => {
    let filtered = feedbacks.filter(feedback => {
      const matchesSearch = 
        feedback.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
        feedback.userName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        feedback.userEmail?.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = 
        filterStatus === 'all' || feedback.status === filterStatus;
      
      return matchesSearch && matchesStatus;
    });
    
    // Apply sorting
    filtered = sortData(filtered, sortConfig.key, sortConfig.direction);
    setFilteredFeedbacks(filtered);
    setCurrentPage(1);
  }, [searchTerm, filterStatus, feedbacks, sortConfig]);

  // Sorting function
  const sortData = (data, key, direction) => {
    return [...data].sort((a, b) => {
      // Always prioritize Pending status first
      const statusOrder = { 'Pending': 0, 'Replied': 1, 'Cancelled': 2 };
      
      if (a.status !== b.status) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      
      // Then sort by the selected column
      let aValue = a[key];
      let bValue = b[key];

      if (aValue === null || aValue === undefined) aValue = '';
      if (bValue === null || bValue === undefined) bValue = '';

      if (typeof aValue === 'string') {
        aValue = aValue.toLowerCase();
        bValue = bValue.toLowerCase();
      }

      if (aValue < bValue) return direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  };

  const handleSort = (key) => {
    setSortConfig(prevConfig => ({
      key,
      direction: prevConfig.key === key && prevConfig.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  // View feedback
  const handleView = (feedback) => {
    setSelectedFeedback(feedback);
    setShowViewModal(true);
  };

  // Reply to feedback
  const handleReply = (feedback) => {
    setSelectedFeedback(feedback);
    setReplyText(feedback.adminReply || '');
    setReplyErrors({});
    setShowReplyModal(true);
  };

  // Validate reply
  const validateReply = () => {
    const errors = {};
    
    if (!replyText.trim()) {
      errors.reply = 'Reply message is required';
    } else if (replyText.trim().length < 10) {
      errors.reply = 'Reply must be at least 10 characters';
    } else if (replyText.trim().length > 1000) {
      errors.reply = 'Reply must not exceed 1000 characters';
    }
    
    setReplyErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit reply
  const handleSubmitReply = async () => {
    if (!validateReply()) return;

    const adminID = getAdminID();
    if (!adminID) {
      showToast('Admin session not found', 'error');
      return;
    }

    try {
      const response = await axios.put(
        `${API_BASE_URL}/feedback.php?id=${selectedFeedback.feedbackID}`,
        {
          status: 'Replied',
          adminReply: replyText.trim(),
          adminID: adminID
        }
      );

      showToast('Reply sent successfully', 'success');
      setShowReplyModal(false);
      setReplyText('');
      await fetchFeedbacks();
    } catch (error) {
      console.error('Error submitting reply:', error);
      showToast(error.response?.data?.error || 'Failed to send reply', 'error');
    }
  };

  // Cancel feedback
  const handleCancel = async (feedback) => {
    if (!window.confirm('Are you sure you want to cancel this feedback?')) return;

    try {
      await axios.put(
        `${API_BASE_URL}/feedback.php?id=${feedback.feedbackID}`,
        { status: 'Cancelled' }
      );

      showToast('Feedback cancelled successfully', 'success');
      await fetchFeedbacks();
    } catch (error) {
      console.error('Error cancelling feedback:', error);
      showToast(error.response?.data?.error || 'Failed to cancel feedback', 'error');
    }
  };

  // Delete feedback
  const handleDelete = (feedback) => {
    setSelectedFeedback(feedback);
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    try {
      await axios.delete(
        `${API_BASE_URL}/feedback.php?id=${selectedFeedback.feedbackID}`
      );

      showToast('Feedback deleted successfully', 'success');
      setShowDeleteModal(false);
      await fetchFeedbacks();
    } catch (error) {
      console.error('Error deleting feedback:', error);
      showToast(error.response?.data?.error || 'Failed to delete feedback', 'error');
    }
  };

  // Pagination
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredFeedbacks.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredFeedbacks.length / itemsPerPage);

  const handlePageChange = (page) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };

  // Get status badge class
  const getStatusBadge = (status) => {
    switch (status) {
      case 'Pending':
        return 'status-badge status-pending';
      case 'Replied':
        return 'status-badge status-active';
      case 'Cancelled':
        return 'status-badge status-inactive';
      default:
        return 'status-badge';
    }
  };

  // Format date
  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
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
              placeholder="Search feedbacks..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="filter-item filter-compact">
            <label>Status:</label>
            <select 
              value={filterStatus} 
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All Status</option>
              <option value="Pending">Pending</option>
              <option value="Replied">Replied</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
          <button 
            className="btn-clear-filters" 
            onClick={handleClearFilters}
            title="Clear all filters"
          >
            <FilterX size={20} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading">Loading feedbacks...</div>
      ) : (
        <div className="table-container">
          <table className="contents-table">
            <thead>
              <tr>
                <th onClick={() => handleSort('feedbackID')} className="sortable">
                  ID {sortConfig.key === 'feedbackID' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('userName')} className="sortable">
                  User {sortConfig.key === 'userName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('message')} className="sortable">
                  Message {sortConfig.key === 'message' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('submittedDate')} className="sortable">
                  Submitted {sortConfig.key === 'submittedDate' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th onClick={() => handleSort('status')} className="sortable">
                  Status {sortConfig.key === 'status' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {currentItems.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '40px' }}>
                    No feedbacks found
                  </td>
                </tr>
              ) : (
                currentItems.map((feedback) => (
                  <tr key={feedback.feedbackID}>
                    <td>{feedback.feedbackID}</td>
                    <td>
                      <div>
                        <div style={{ fontWeight: '600' }}>{feedback.userName || 'Unknown'}</div>
                        <div style={{ fontSize: '12px', color: '#666' }}>{feedback.userEmail || 'N/A'}</div>
                      </div>
                    </td>
                    <td>
                      <div style={{ 
                        maxWidth: '300px', 
                        overflow: 'hidden', 
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}>
                        {feedback.message}
                      </div>
                    </td>
                    <td>{formatDate(feedback.submittedDate)}</td>
                    <td>
                      <span className={getStatusBadge(feedback.status)}>
                        {feedback.status}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="btn-icon btn-view"
                          onClick={() => handleView(feedback)}
                          title="View Details"
                        >
                          <Eye size={18} />
                        </button>
                        {feedback.status === 'Pending' && (
                          <button
                            className="btn-icon btn-edit"
                            onClick={() => handleReply(feedback)}
                            title="Reply"
                          >
                            <MessageSquare size={18} />
                          </button>
                        )}
                        <button
                          className="btn-icon btn-delete"
                          onClick={() => handleDelete(feedback)}
                          title="Delete"
                        >
                          <Trash2 size={18} />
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
      {filteredFeedbacks.length > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          itemsPerPage={itemsPerPage}
          totalItems={filteredFeedbacks.length}
          onPageChange={handlePageChange}
          onItemsPerPageChange={handleItemsPerPageChange}
        />
      )}

      {/* View Modal */}
      {showViewModal && selectedFeedback && (
        <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Feedback Details</h3>
              <button className="close-btn" onClick={() => setShowViewModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <strong>Feedback ID:</strong>
                <span>{selectedFeedback.feedbackID}</span>
              </div>
              <div className="detail-row">
                <strong>Status:</strong>
                <span className={getStatusBadge(selectedFeedback.status)}>
                  {selectedFeedback.status}
                </span>
              </div>
              <div className="detail-row">
                <strong>User Name:</strong>
                <span>{selectedFeedback.userName || 'Unknown'}</span>
              </div>
              <div className="detail-row">
                <strong>User Email:</strong>
                <span>{selectedFeedback.userEmail || 'N/A'}</span>
              </div>
              <div className="detail-row">
                <strong>Submitted Date:</strong>
                <span>{formatDate(selectedFeedback.submittedDate)}</span>
              </div>
              {selectedFeedback.replyDate && (
                <div className="detail-row">
                  <strong>Reply Date:</strong>
                  <span>{formatDate(selectedFeedback.replyDate)}</span>
                </div>
              )}
              <div className="detail-row full-width">
                <strong>Message:</strong>
                <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0 0', color: '#333' }}>
                  {selectedFeedback.message}
                </p>
              </div>
              {selectedFeedback.adminReply && (
                <div className="detail-row full-width">
                  <strong>Admin Reply:</strong>
                  <p style={{ 
                    whiteSpace: 'pre-wrap', 
                    margin: '8px 0 0 0',
                    padding: '12px',
                    background: '#f8f9fa',
                    borderRadius: '8px',
                    borderLeft: '4px solid #1e3c72',
                    color: '#333'
                  }}>
                    {selectedFeedback.adminReply}
                  </p>
                </div>
              )}
            </div>
            <div className="modal-footer">
              {selectedFeedback.status === 'Pending' && (
                <button className="btn-primary" onClick={() => {
                  setShowViewModal(false);
                  handleReply(selectedFeedback);
                }}>
                  Reply to Feedback
                </button>
              )}
              <button className="btn-secondary" onClick={() => setShowViewModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reply Modal */}
      {showReplyModal && selectedFeedback && (
        <div className="modal-overlay" onClick={() => setShowReplyModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Reply to Feedback</h3>
              <button className="close-btn" onClick={() => setShowReplyModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <strong>User:</strong>
                <span>{selectedFeedback.userName} ({selectedFeedback.userEmail})</span>
              </div>
              <div className="detail-row full-width">
                <strong>Original Message:</strong>
                <p style={{ 
                  whiteSpace: 'pre-wrap', 
                  margin: '8px 0 0 0',
                  padding: '12px',
                  background: '#f8f9fa',
                  borderRadius: '8px',
                  color: '#333'
                }}>
                  {selectedFeedback.message}
                </p>
              </div>
              <div className="form-group">
                <label>Your Reply <span className="required">*</span></label>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type your reply here..."
                  rows="6"
                  className={replyErrors.reply ? 'error' : ''}
                />
                {replyErrors.reply && (
                  <span className="error-message">{replyErrors.reply}</span>
                )}
                <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                  {replyText.length} / 1000 characters
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-primary" onClick={handleSubmitReply}>
                Send Reply
              </button>
              <button className="btn-secondary" onClick={() => setShowReplyModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && selectedFeedback && (
        <div className="modal-overlay" onClick={() => setShowDeleteModal(false)}>
          <div className="modal-content confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Confirm Delete</h3>
              <button className="close-btn" onClick={() => setShowDeleteModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              <p>Are you sure you want to delete this feedback?</p>
              <div className="detail-row">
                <strong>From:</strong>
                <span>{selectedFeedback.userName}</span>
              </div>
              <div className="detail-row">
                <strong>Message:</strong>
                <span>{selectedFeedback.message.substring(0, 100)}{selectedFeedback.message.length > 100 ? '...' : ''}</span>
              </div>
              <p style={{ color: '#dc2626', marginTop: '16px', fontWeight: '600' }}>
                This action cannot be undone.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn-danger" onClick={confirmDelete}>
                Delete Feedback
              </button>
              <button className="btn-secondary" onClick={() => setShowDeleteModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeedbackManagement;





