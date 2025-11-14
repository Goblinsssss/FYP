import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { Clock, Target, Award, TrendingUp, CheckCircle, XCircle, AlertCircle, Zap, Calendar } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Challenges.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';

const Challenges = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [challenges, setChallenges] = useState([]);
  const [selectedChallenge, setSelectedChallenge] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: '' });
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
    fetchChallenges();
  }, []);

  const fetchChallenges = async () => {
    try {
      setLoading(true);
      
      const response = await axios.get(`${API_BASE_URL}/challenges.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.data.success) {
        const challengesData = Array.isArray(response.data.challenges) ? response.data.challenges : [];
        
        // Sort challenges: in_progress first, then others
        const sortedChallenges = challengesData.sort((a, b) => {
          if (a.status === 'in_progress' && b.status !== 'in_progress') return -1;
          if (a.status !== 'in_progress' && b.status === 'in_progress') return 1;
          
          // Within same status group, sort by taskType (daily first, then weekly)
          const typeOrder = { 'daily': 1, 'weekly': 2, 'challenge': 3 };
          return (typeOrder[a.taskType] || 99) - (typeOrder[b.taskType] || 99);
        });
        
        setChallenges(sortedChallenges);
      } else {
        showToast(response.data.error || 'Failed to load challenges', 'error');
        setChallenges([]);
      }
    } catch (err) {
      console.error('Error fetching challenges:', err);
      showToast('Failed to load challenges', 'error');
      setChallenges([]);
    } finally {
      setLoading(false);
    }
  };

  const handleTakeChallenge = async (taskID) => {
    try {
      const response = await axios.post(`${API_BASE_URL}/take-challenge.php`, {
        taskID
      }, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.data.success) {
        showToast('Challenge started successfully! 🚀', 'success');
        // Close the modal
        setSelectedChallenge(null);
        // Refresh challenges to update status
        await fetchChallenges();
      } else {
        showToast(response.data.error || 'Failed to start challenge', 'error');
      }
    } catch (err) {
      console.error('Error taking challenge:', err);
      showToast('Failed to start challenge', 'error');
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="status-icon completed" size={20} />;
      case 'in_progress':
        return <TrendingUp className="status-icon in-progress" size={20} />;
      case 'expired':
        return <XCircle className="status-icon expired" size={20} />;
      default:
        return <Target className="status-icon available" size={20} />;
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'completed':
        return 'Completed';
      case 'in_progress':
        return 'In Progress';
      case 'expired':
        return 'Expired';
      default:
        return 'Available';
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return '#10b981';
      case 'in_progress':
        return '#3b82f6';
      case 'expired':
        return '#ef4444';
      default:
        return '#6b7280';
    }
  };

  const getTimeLimitText = (taskType) => {
    switch (taskType) {
      case 'daily':
        return 'Must be completed by end of today';
      case 'weekly':
        return 'Must be completed within 7 days';
      case 'challenge':
        return 'Ongoing challenge';
      default:
        return 'No time limit';
    }
  };

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="learning-content">
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading your challenges...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="user-page-content">
        <UserTopBar
          title="Challenges"
          user={user}
          onLogout={onLogout}
        />

        <div className="learning-content">
          {challenges.length === 0 ? (
            <div className="empty-state">
              <Target size={64} />
              <h2>No Challenges Available</h2>
              <p>No current challenges. Please check back later.</p>
            </div>
          ) : (
            <div className="challenges-container">
              {/* In Progress Challenges Section */}
              {challenges.filter(c => c.status === 'in_progress').length > 0 && (
                <div className="challenges-section in-progress-section">
                  <div className="section-header">
                    <TrendingUp size={24} className="section-icon" />
                    <div>
                      <h2 className="section-title">In Progress</h2>
                      <p className="section-subtitle">Continue working on these challenges</p>
                    </div>
                  </div>
                  <div className="challenges-grid">
                    {challenges.filter(c => c.status === 'in_progress').map((challenge) => (
                      <div
                        key={challenge.taskID}
                        className={`challenge-card ${challenge.status}`}
                        onClick={() => setSelectedChallenge(challenge)}
                      >
                        <div className="challenge-header">
                          <div className="challenge-type-badge">
                            {challenge.taskType === 'daily' ? <Clock size={16} /> : challenge.taskType === 'weekly' ? <TrendingUp size={16} /> : <Calendar size={16} />}
                            <span>{challenge.taskType === 'daily' ? 'Daily' : challenge.taskType === 'weekly' ? 'Weekly' : 'Challenge'}</span>
                          </div>
                          <div className="challenge-status" style={{ color: getStatusColor(challenge.status) }}>
                            {getStatusIcon(challenge.status)}
                            <span>{getStatusLabel(challenge.status)}</span>
                          </div>
                        </div>

                        <h3 className="challenge-title">{challenge.title}</h3>
                        <p className="challenge-description">{challenge.description}</p>

                        <div className="challenge-progress-large">
                          <div className="progress-header">
                            <span className="progress-label">Progress</span>
                            <span className="progress-text">{challenge.progress || 0} / {challenge.targetValue}</span>
                          </div>
                          <div className="progress-bar">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${challenge.targetValue > 0 ? Math.min((challenge.progress || 0) / challenge.targetValue * 100, 100) : 0}%`,
                                borderRadius: challenge.progress >= challenge.targetValue ? '8px' : '8px 0 0 8px'
                              }}
                            ></div>
                          </div>
                          {challenge.endDate && (
                            <div className="progress-footer">
                              <Calendar size={14} />
                              <span>Ends: {new Date(challenge.endDate).toLocaleDateString()}</span>
                            </div>
                          )}
                        </div>

                        <div className="challenge-footer">
                          <div className="challenge-reward">
                            <Award size={16} />
                            <span>{challenge.rewardPoints} XP</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Other Challenges Section */}
              {challenges.filter(c => c.status !== 'in_progress').length > 0 && (
                <div className="challenges-section available-section">
                  <div className="section-header">
                    <Target size={24} className="section-icon" />
                    <div>
                      <h2 className="section-title">Available Challenges</h2>
                      <p className="section-subtitle">Start a new challenge to earn rewards</p>
                    </div>
                  </div>
                  <div className="challenges-grid">
                    {challenges.filter(c => c.status !== 'in_progress').map((challenge) => (
                    <div
                      key={challenge.taskID}
                      className={`challenge-card ${challenge.status}`}
                      onClick={() => setSelectedChallenge(challenge)}
                    >
                      <div className="challenge-header">
                        <div className="challenge-type-badge">
                          {challenge.taskType === 'daily' ? <Clock size={16} /> : challenge.taskType === 'weekly' ? <TrendingUp size={16} /> : <Calendar size={16} />}
                          <span>{challenge.taskType === 'daily' ? 'Daily' : challenge.taskType === 'weekly' ? 'Weekly' : 'Challenge'}</span>
                        </div>
                        <div className="challenge-status" style={{ color: getStatusColor(challenge.status) }}>
                          {getStatusIcon(challenge.status)}
                          <span>{getStatusLabel(challenge.status)}</span>
                        </div>
                      </div>

                      <h3 className="challenge-title">{challenge.title}</h3>
                      <p className="challenge-description">{challenge.description}</p>

                      <div className="challenge-footer">
                        <div className="challenge-reward">
                          <Award size={16} />
                          <span>{challenge.rewardPoints} XP</span>
                        </div>
                        {challenge.status === 'in_progress' && (
                          <div className="challenge-progress">
                            <span>{challenge.progress || 0} / {challenge.targetValue}</span>
                            <div className="progress-bar">
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${challenge.targetValue > 0 ? Math.min((challenge.progress || 0) / challenge.targetValue * 100, 100) : 0}%`
                                }}
                              ></div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

              {/* Challenge Details Modal */}
              {selectedChallenge && (
                <div className="modal-overlay" onClick={() => setSelectedChallenge(null)}>
                  <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                    <button className="modal-close" onClick={() => setSelectedChallenge(null)}>
                      ×
                    </button>

                    <div className="challenge-details">
                      <div className="details-header">
                        <div className="details-type-badge">
                          {selectedChallenge.taskType === 'daily' ? <Clock size={20} /> : selectedChallenge.taskType === 'weekly' ? <TrendingUp size={20} /> : <Calendar size={20} />}
                          <span>{selectedChallenge.taskType === 'daily' ? 'Daily' : selectedChallenge.taskType === 'weekly' ? 'Weekly' : ''} Challenge</span>
                        </div>
                        <div className="details-status" style={{ color: getStatusColor(selectedChallenge.status) }}>
                          {getStatusIcon(selectedChallenge.status)}
                          <span>{getStatusLabel(selectedChallenge.status)}</span>
                        </div>
                      </div>

                      <h2 className="details-title">{selectedChallenge.title}</h2>
                      <p className="details-description">{selectedChallenge.description}</p>

                      <div className="details-info">
                        <div className="info-item">
                          <Target size={18} />
                          <div>
                            <strong>Requirement:</strong>
                            <p>Complete {selectedChallenge.targetValue} {selectedChallenge.taskType === 'daily' ? 'today' : selectedChallenge.taskType === 'weekly' ? 'this week' : 'times'}</p>
                          </div>
                        </div>

                        <div className="info-item">
                          <Clock size={18} />
                          <div>
                            <strong>Time Limit:</strong>
                            <p>{getTimeLimitText(selectedChallenge.taskType)}</p>
                            {selectedChallenge.endDate && selectedChallenge.status === 'in_progress' && (
                              <p style={{ marginTop: '4px', fontSize: '13px', color: '#6b7280' }}>
                                <Calendar size={12} style={{ display: 'inline', marginRight: '4px' }} />
                                Ends: {new Date(selectedChallenge.endDate).toLocaleDateString()}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="info-item">
                          <Award size={18} />
                          <div>
                            <strong>Reward:</strong>
                            <p>{selectedChallenge.rewardPoints} Experience Points (XP)</p>
                          </div>
                        </div>

                        {selectedChallenge.status === 'in_progress' && (
                          <div className="info-item">
                            <TrendingUp size={18} />
                            <div>
                              <strong>Progress:</strong>
                              <p>{selectedChallenge.progress || 0} / {selectedChallenge.targetValue} completed</p>
                              <div className="progress-bar-large">
                                <div
                                  className="progress-fill"
                                  style={{
                                    width: `${selectedChallenge.targetValue > 0 ? Math.min((selectedChallenge.progress || 0) / selectedChallenge.targetValue * 100, 100) : 0}%`
                                  }}
                                ></div>
                              </div>
                            </div>
                          </div>
                        )}

                        {selectedChallenge.status === 'completed' && selectedChallenge.completedAt && (
                          <div className="info-item">
                            <CheckCircle size={18} />
                            <div>
                              <strong>Completed:</strong>
                              <p>{new Date(selectedChallenge.completedAt).toLocaleDateString()}</p>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="details-actions">
                        {selectedChallenge.status === 'available' && (
                          <button
                            className="btn-primary"
                            onClick={() => handleTakeChallenge(selectedChallenge.taskID)}
                          >
                            <Zap size={18} />
                            Take Challenge
                          </button>
                        )}
                        {selectedChallenge.status === 'in_progress' && (
                          <button
                            className="btn-secondary"
                            onClick={() => {
                              // Navigate to relevant page based on challenge type
                              if (selectedChallenge.title.toLowerCase().includes('quiz')) {
                                navigate('/quizzes');
                              } else if (selectedChallenge.title.toLowerCase().includes('exercise')) {
                                navigate('/learning-path');
                              } else {
                                navigate('/');
                              }
                            }}
                          >
                            Continue Challenge
                          </button>
                        )}
                        {selectedChallenge.status === 'completed' && (
                          <div className="completed-badge-large">
                            <CheckCircle size={24} />
                            <span>Challenge Completed!</span>
                          </div>
                        )}
                        {selectedChallenge.status === 'expired' && (
                          <div className="expired-badge-large">
                            <XCircle size={24} />
                            <span>Challenge Expired</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
              </div>
            )}

            {/* Challenge Details Modal */}
            {selectedChallenge && (
              <div className="modal-overlay" onClick={() => setSelectedChallenge(null)}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                  <button className="modal-close" onClick={() => setSelectedChallenge(null)}>
                    ×
                  </button>

                  <div className="challenge-details">
                    <div className="details-header">
                      <div className="details-type-badge">
                        {selectedChallenge.taskType === 'daily' ? <Clock size={20} /> : selectedChallenge.taskType === 'weekly' ? <TrendingUp size={20} /> : <Calendar size={20} />}
                        <span>{selectedChallenge.taskType === 'daily' ? 'Daily' : selectedChallenge.taskType === 'weekly' ? 'Weekly' : ''} Challenge</span>
                      </div>
                      <div className="details-status" style={{ color: getStatusColor(selectedChallenge.status) }}>
                        {getStatusIcon(selectedChallenge.status)}
                        <span>{getStatusLabel(selectedChallenge.status)}</span>
                      </div>
                    </div>

                    <h2 className="details-title">{selectedChallenge.title}</h2>
                    <p className="details-description">{selectedChallenge.description}</p>

                    <div className="details-info">
                      <div className="info-item">
                        <Target size={18} />
                        <div>
                          <strong>Requirement:</strong>
                          <p>Complete {selectedChallenge.targetValue} {selectedChallenge.taskType === 'daily' ? 'today' : selectedChallenge.taskType === 'weekly' ? 'this week' : 'times'}</p>
                        </div>
                      </div>

                      <div className="info-item">
                        <Clock size={18} />
                        <div>
                          <strong>Time Limit:</strong>
                          <p>{getTimeLimitText(selectedChallenge.taskType)}</p>
                          {selectedChallenge.endDate && selectedChallenge.status === 'in_progress' && (
                            <p style={{ marginTop: '4px', fontSize: '13px', color: '#6b7280' }}>
                              <Calendar size={12} style={{ display: 'inline', marginRight: '4px' }} />
                              Ends: {new Date(selectedChallenge.endDate).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="info-item">
                        <Award size={18} />
                        <div>
                          <strong>Reward:</strong>
                          <p>{selectedChallenge.rewardPoints} Experience Points (XP)</p>
                        </div>
                      </div>

                      {selectedChallenge.status === 'in_progress' && (
                        <div className="info-item">
                          <TrendingUp size={18} />
                          <div>
                            <strong>Progress:</strong>
                            <p>{selectedChallenge.progress || 0} / {selectedChallenge.targetValue} completed</p>
                            <div className="progress-bar-large">
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${selectedChallenge.targetValue > 0 ? Math.min((selectedChallenge.progress || 0) / selectedChallenge.targetValue * 100, 100) : 0}%`
                                }}
                              ></div>
                            </div>
                          </div>
                        </div>
                      )}

                      {selectedChallenge.status === 'completed' && selectedChallenge.completedAt && (
                        <div className="info-item">
                          <CheckCircle size={18} />
                          <div>
                            <strong>Completed:</strong>
                            <p>{new Date(selectedChallenge.completedAt).toLocaleDateString()}</p>
                          </div>
                        </div>
                      )}
                      {selectedChallenge.status === 'expired' && (
                        <div className="info-item">
                          <XCircle size={18} />
                          <div>
                            <strong>Status:</strong>
                            <p>This challenge has expired.</p>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="details-actions">
                      {selectedChallenge.status === 'available' && (
                        <button
                          className="btn-primary"
                          onClick={() => handleTakeChallenge(selectedChallenge.taskID)}
                        >
                          <Zap size={18} />
                          Take Challenge
                        </button>
                      )}
                      {selectedChallenge.status === 'in_progress' && (
                        <button
                          className="btn-secondary"
                          onClick={() => {
                            // Navigate to relevant page based on challenge type
                            if (selectedChallenge.title.toLowerCase().includes('quiz')) {
                              navigate('/quizzes');
                            } else if (selectedChallenge.title.toLowerCase().includes('exercise')) {
                              navigate('/learning-path');
                            } else {
                              navigate('/');
                            }
                          }}
                        >
                          Continue Challenge
                        </button>
                      )}
                      {selectedChallenge.status === 'completed' && (
                        <div className="completed-badge-large">
                          <CheckCircle size={24} />
                          <span>Challenge Completed!</span>
                        </div>
                      )}
                      {selectedChallenge.status === 'expired' && (
                        <div className="expired-badge-large">
                          <XCircle size={24} />
                          <span>Challenge Expired</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Toast Notification */}
          {toast.show && (
            <div className={`toast-notification toast-${toast.type}`}>
              <span className="toast-icon">
                {toast.type === 'success' ? '✅' : '❌'}
              </span>
              {toast.message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Challenges;
