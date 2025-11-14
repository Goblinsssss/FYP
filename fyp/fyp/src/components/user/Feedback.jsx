import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import Pagination from '../shared/Pagination';
import { MessageSquare, Send, AlertCircle, CheckCircle, Eye, X, Search, FilterX } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Feedback.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';

const Feedback = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [activeTab, setActiveTab] = useState('submit'); // 'submit' or 'history'
  const [formData, setFormData] = useState({
    subject: '',
    message: '',
    category: ''
  });
  const [errors, setErrors] = useState({});
  const [toast, setToast] = useState({ show: false, message: '', type: '' });
  const [feedbacks, setFeedbacks] = useState([]);
  const [filteredFeedbacks, setFilteredFeedbacks] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [selectedFeedback, setSelectedFeedback] = useState(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const token = localStorage.getItem('token');
  
  // Get user data from localStorage
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    if (activeTab === 'history') {
      fetchFeedbackHistory();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'history') {
      filterFeedbacks();
    }
  }, [searchTerm, filterStatus, dateRange, feedbacks]);

  const fetchFeedbackHistory = async () => {
    try {
      setLoadingHistory(true);
      const response = await axios.get(`${API_BASE_URL}/user-feedback.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.data.success) {
        const feedbacksData = Array.isArray(response.data.feedbacks) ? response.data.feedbacks : [];
        setFeedbacks(feedbacksData);
        setFilteredFeedbacks(feedbacksData);
      } else {
        showToast(response.data.error || 'Failed to load feedback history', 'error');
        setFeedbacks([]);
        setFilteredFeedbacks([]);
      }
    } catch (err) {
      console.error('Error fetching feedback history:', err);
      showToast('Failed to load feedback history', 'error');
      setFeedbacks([]);
      setFilteredFeedbacks([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Handle Start Date change with validation
  const handleStartDateChange = (value) => {
    setDateRange({ ...dateRange, startDate: value });
    // If End Date is set and Start Date is later than End Date, clear End Date
    if (value && dateRange.endDate && new Date(value) > new Date(dateRange.endDate)) {
      setDateRange({ ...dateRange, startDate: value, endDate: '' });
      showToast('End Date cleared - Start Date cannot be later than End Date', 'info');
    }
  };

  // Handle End Date change with validation
  const handleEndDateChange = (value) => {
    // Validate that End Date is not earlier than Start Date
    if (dateRange.startDate && value && new Date(value) < new Date(dateRange.startDate)) {
      showToast('End Date cannot be earlier than Start Date', 'error');
      return; // Don't set the value
    }
    setDateRange({ ...dateRange, endDate: value });
  };

  const filterFeedbacks = () => {
    let filtered = feedbacks.filter(feedback => {
      const matchesSearch = !searchTerm || 
        feedback.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
        feedback.feedbackID.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = filterStatus === 'all' || feedback.status === filterStatus;
      
      // Date range filter
      let matchesDateRange = true;
      if (dateRange.startDate || dateRange.endDate) {
        const feedbackDate = new Date(feedback.submittedDate);
        feedbackDate.setHours(0, 0, 0, 0); // Reset time to start of day
        
        if (dateRange.startDate) {
          const startDate = new Date(dateRange.startDate);
          startDate.setHours(0, 0, 0, 0);
          if (feedbackDate < startDate) {
            matchesDateRange = false;
          }
        }
        
        if (dateRange.endDate) {
          const endDate = new Date(dateRange.endDate);
          endDate.setHours(23, 59, 59, 999); // End of day
          if (feedbackDate > endDate) {
            matchesDateRange = false;
          }
        }
      }
      
      return matchesSearch && matchesStatus && matchesDateRange;
    });
    
    setFilteredFeedbacks(filtered);
    setCurrentPage(1); // Reset to first page when filtering
  };

  const handleView = (feedback) => {
    setSelectedFeedback(feedback);
    setShowViewModal(true);
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-MY', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Replied':
        return 'status-badge status-replied';
      case 'Pending':
        return 'status-badge status-pending';
      case 'Cancelled':
        return 'status-badge status-cancelled';
      default:
        return 'status-badge';
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    // Subject validation (required)
    if (!formData.subject || !formData.subject.trim()) {
      newErrors.subject = 'Subject is required';
    } else {
      const trimmedSubject = formData.subject.trim();
      if (trimmedSubject.length < 3) {
        newErrors.subject = 'Subject must be at least 3 characters long';
      } else if (trimmedSubject.length > 150) {
        newErrors.subject = 'Subject must not exceed 150 characters';
      }
    }

    // Category validation (required)
    if (!formData.category || !formData.category.trim()) {
      newErrors.category = 'Category is required';
    }

    // Message validation (required)
    if (!formData.message || !formData.message.trim()) {
      newErrors.message = 'Message is required';
    } else {
      const trimmedMessage = formData.message.trim();
      if (trimmedMessage.length < 10) {
        newErrors.message = 'Message must be at least 10 characters long';
      } else if (trimmedMessage.length > 2000) {
        newErrors.message = 'Message must not exceed 2000 characters';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      showToast('Please complete all required fields', 'error');
      return;
    }

    try {
      setLoading(true);

      const response = await axios.post(`${API_BASE_URL}/submit-feedback.php`, {
        message: formData.message.trim(),
        subject: formData.subject.trim(),
        category: formData.category.trim()
      }, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.data.success) {
        showToast(response.data.message || 'Your feedback has been submitted successfully', 'success');
        // Reset form
        setFormData({
          subject: '',
          message: '',
          category: ''
        });
        setErrors({});
        // Refresh feedback history if on history tab
        if (activeTab === 'history') {
          await fetchFeedbackHistory();
        }
      } else {
        showToast(response.data.error || 'Failed to submit feedback', 'error');
      }
    } catch (err) {
      console.error('Error submitting feedback:', err);
      showToast('Failed to submit feedback', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="user-page-content">
        <UserTopBar
          title="Feedback"
          user={user}
          onLogout={onLogout}
        />

        <div className="learning-content">
          {/* Tabs */}
          <div className="feedback-tabs">
            <button
              className={`feedback-tab ${activeTab === 'submit' ? 'active' : ''}`}
              onClick={() => setActiveTab('submit')}
            >
              <Send size={18} />
              Submit Feedback
            </button>
            <button
              className={`feedback-tab ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              <MessageSquare size={18} />
              My Feedback History
            </button>
          </div>

          {activeTab === 'submit' && (
          <div className="feedback-container">
            <div className="feedback-header">
              <div className="feedback-icon-wrapper">
                <MessageSquare size={32} />
              </div>
              <div>
                <h2>Share Your Feedback</h2>
                <p>We'd love to hear your thoughts, suggestions, or report any issues you've encountered.</p>
              </div>
            </div>

            <form className="feedback-form" onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="subject">Subject <span className="required-asterisk">*</span></label>
                  <input
                  type="text"
                  id="subject"
                  name="subject"
                  value={formData.subject}
                  onChange={handleChange}
                  placeholder="Brief description of your feedback (max 150 characters)"
                  className={errors.subject ? 'error' : ''}
                  maxLength={150}
                />
                {formData.subject && (
                  <div className="char-count-small">
                    {formData.subject.length} / 150 characters
                  </div>
                )}
                {errors.subject && <span className="error-message">{errors.subject}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="category">Category <span className="required-asterisk">*</span></label>
                <select
                  id="category"
                  name="category"
                  value={formData.category}
                  onChange={handleChange}
                  className={errors.category ? 'error' : ''}
                >
                  <option value="">Select a category</option>
                  <option value="Bug Report">Bug Report</option>
                  <option value="Feature Request">Feature Request</option>
                  <option value="Improvement">Improvement</option>
                  <option value="General">General</option>
                </select>
                {errors.category && <span className="error-message">{errors.category}</span>}
              </div>

              <div className="form-group">
                <label htmlFor="message">
                  Message <span className="required">*</span>
                </label>
                <textarea
                  id="message"
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Please provide details about your feedback, suggestion, or issue... (min 10, max 2000 characters)"
                  rows={8}
                  className={errors.message ? 'error' : ''}
                  maxLength={2000}
                />
                {errors.message && <span className="error-message">{errors.message}</span>}
                <div className="char-count">
                  <span className={formData.message.length > 2000 ? 'char-count-error' : ''}>
                    {formData.message.length}
                  </span>
                  / 2000 characters
                  {formData.message.trim().length > 0 && formData.message.trim().length < 10 && (
                    <span className="char-count-warning"> (minimum 10 characters required)</span>
                  )}
                </div>
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn-submit"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <div className="spinner-small"></div>
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send size={18} />
                      Submit Feedback
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
          )}

          {activeTab === 'history' && (
            <div className="feedback-history-container">
              {/* Search and Filter */}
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
                  <div className="filter-item filter-compact">
                    <label>From Date:</label>
                    <input
                      type="date"
                      value={dateRange.startDate}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                      max={dateRange.endDate || new Date().toISOString().split('T')[0]}
                    />
                  </div>
                  <div className="filter-item filter-compact">
                    <label>To Date:</label>
                    <input
                      type="date"
                      value={dateRange.endDate}
                      onChange={(e) => handleEndDateChange(e.target.value)}
                      min={dateRange.startDate}
                      max={new Date().toISOString().split('T')[0]}
                    />
                  </div>
                  <button 
                    className="btn-clear-filters" 
                    onClick={() => {
                      setSearchTerm('');
                      setFilterStatus('all');
                      setDateRange({ startDate: '', endDate: '' });
                    }}
                    title="Clear all filters"
                  >
                    <FilterX size={20} />
                  </button>
                </div>
              </div>

              {/* Feedback Table */}
              {loadingHistory ? (
                <div className="loading-state">
                  <div className="spinner"></div>
                  <p>Loading your feedback history...</p>
                </div>
              ) : filteredFeedbacks.length === 0 ? (
                <div className="empty-state">
                  <MessageSquare size={64} />
                  <h2>No Feedback Found</h2>
                  <p>{searchTerm || filterStatus !== 'all' 
                    ? 'No feedback matches your search criteria. Try adjusting your filters.' 
                    : "You haven't submitted any feedback yet. Submit your first feedback above!"}</p>
                </div>
              ) : (
                <>
                  <div className="feedback-table-container">
                    <table className="feedback-table">
                      <thead>
                        <tr>
                          <th style={{ width: '60px' }}>#</th>
                          <th>Message</th>
                          <th>Submitted Date</th>
                          <th>Status</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredFeedbacks
                          .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                          .map((feedback, index) => (
                            <tr key={feedback.feedbackID}>
                              <td className="feedback-number">{(currentPage - 1) * itemsPerPage + index + 1}</td>
                              <td className="feedback-message">
                                <div className="message-preview">
                                  {feedback.message.length > 100
                                    ? feedback.message.substring(0, 100) + '...'
                                    : feedback.message}
                                </div>
                              </td>
                              <td className="feedback-date">{formatDate(feedback.submittedDate)}</td>
                              <td>
                                <span className={getStatusBadge(feedback.status)}>
                                  {feedback.status}
                                </span>
                                {feedback.adminReply && (
                                  <div className="reply-indicator" title="You have a reply">
                                    <CheckCircle size={14} />
                                  </div>
                                )}
                              </td>
                              <td>
                                <button
                                  className="view-btn"
                                  onClick={() => handleView(feedback)}
                                  title="View details"
                                >
                                  <Eye size={18} />
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  {filteredFeedbacks.length > 0 && (
                    <Pagination
                      currentPage={currentPage}
                      totalPages={Math.ceil(filteredFeedbacks.length / itemsPerPage)}
                      onPageChange={setCurrentPage}
                      itemsPerPage={itemsPerPage}
                      onItemsPerPageChange={setItemsPerPage}
                      totalItems={filteredFeedbacks.length}
                    />
                  )}
                </>
              )}
            </div>
          )}

          {/* View Feedback Modal */}
          {showViewModal && selectedFeedback && (
            <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
              <div className="modal-content feedback-modal" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                  <h3>Feedback Details</h3>
                  <button className="modal-close" onClick={() => setShowViewModal(false)}>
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
                    <strong>Your Message:</strong>
                    <div className="message-content">
                      {selectedFeedback.message}
                    </div>
                  </div>
                  {selectedFeedback.adminReply ? (
                    <div className="detail-row full-width">
                      <strong>Admin Reply:</strong>
                      <div className="admin-reply">
                        {selectedFeedback.adminReply}
                      </div>
                    </div>
                  ) : (
                    <div className="detail-row full-width">
                      <div className="no-reply">
                        <AlertCircle size={20} />
                        <span>No reply yet. Admin will respond soon.</span>
                      </div>
                    </div>
                  )}
                </div>
                <div className="modal-footer">
                  <button className="btn-secondary" onClick={() => setShowViewModal(false)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Toast Notification */}
          {toast.show && (
            <div className={`toast-notification toast-${toast.type}`}>
              <span className="toast-icon">
                {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
              </span>
              {toast.message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Feedback;

