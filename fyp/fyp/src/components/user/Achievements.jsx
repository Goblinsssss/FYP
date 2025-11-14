import React, { useState, useEffect } from 'react';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { Trophy, Lock, Award, Sparkles } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Achievements.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';

const Achievements = ({ onLogout }) => {
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const token = localStorage.getItem('token');
  
  // Get user data from localStorage
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  // Toast notification state
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    fetchAchievements();
  }, []);

  const fetchAchievements = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_BASE_URL}/user-achievements.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (response.data.success) {
        setAchievements(Array.isArray(response.data.allAchievements) ? response.data.allAchievements : []);
      } else {
        showToast(response.data.error || 'Failed to load achievements', 'error');
        setAchievements([]);
      }
    } catch (err) {
      console.error('Error fetching achievements:', err);
      showToast('Failed to load achievements', 'error');
      setAchievements([]);
    } finally {
      setLoading(false);
    }
  };

  const earnedCount = achievements.filter(a => a.earned).length;
  const totalCount = achievements.length;

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="learning-content">
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading your achievements...</p>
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
        {/* Toast Notification */}
        {toast.show && (
          <div className={`toast-notification toast-${toast.type}`}>
            {toast.message}
          </div>
        )}

        <UserTopBar
          title="My Achievements"
          user={user}
          onLogout={onLogout}
        />

        {/* Content */}
        <div className="learning-content">
          {/* Summary Card */}
          <div className="achievements-summary">
            <div className="summary-card">
              <Trophy className="summary-icon" size={32} />
              <div className="summary-content">
                <h2>{earnedCount} / {totalCount}</h2>
                <p>Achievements Unlocked</p>
              </div>
            </div>
            <div className="summary-progress">
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ 
                    width: `${totalCount > 0 ? (earnedCount / totalCount) * 100 : 0}%`,
                    borderRadius: earnedCount === totalCount ? '8px' : '8px 0 0 8px'
                  }}
                ></div>
              </div>
              <span className="progress-text">
                {totalCount > 0 ? Math.round((earnedCount / totalCount) * 100) : 0}% Complete
              </span>
            </div>
          </div>

          {/* Achievements Grid */}
          <div className="achievements-grid">
            {achievements.length === 0 ? (
              <div className="empty-state">
                <Trophy size={48} />
                <p>No achievements available yet.</p>
              </div>
            ) : (
              achievements.map((achievement) => (
                <div 
                  key={achievement.achievementID} 
                  className={`achievement-card ${achievement.earned ? 'earned' : 'locked'}`}
                >
                  <div className="achievement-icon-wrapper">
                    {achievement.earned ? (
                      <div className="achievement-icon earned-icon">
                        <img 
                          src={`http://localhost/FYPs/backend/${achievement.badgeIcon}`} 
                          alt={achievement.requirement}
                          onError={(e) => {
                            e.target.style.display = 'none';
                            e.target.nextSibling.style.display = 'block';
                          }}
                        />
                        <Trophy className="fallback-icon" size={48} style={{ display: 'none' }} />
                        {achievement.earned && (
                          <div className="earned-badge">
                            <Sparkles size={16} />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="achievement-icon locked-icon">
                        <Lock size={48} />
                      </div>
                    )}
                  </div>
                  
                  <div className="achievement-content">
                    <h3 className="achievement-title">{achievement.requirement}</h3>
                    <p className="achievement-description">{achievement.description}</p>
                    
                    {!achievement.earned && achievement.progress !== null && achievement.progressTarget !== null && (
                      <div className="achievement-progress">
                        <div className="progress-info">
                          <span className="progress-text">{achievement.progress} / {achievement.progressTarget}</span>
                        </div>
                        <div className="progress-bar-small">
                          <div 
                            className="progress-fill-small"
                            style={{
                              width: `${Math.min((achievement.progress / achievement.progressTarget) * 100, 100)}%`,
                              borderRadius: achievement.progress >= achievement.progressTarget ? '4px' : '4px 0 0 4px'
                            }}
                          ></div>
                        </div>
                      </div>
                    )}
                    
                    <div className="achievement-footer">
                      <div className="achievement-reward">
                        <Award size={14} />
                        <span>+{achievement.xpReward} XP</span>
                      </div>
                      {achievement.earned && achievement.earnedDate && (
                        <div className="achievement-date">
                          Earned: {new Date(achievement.earnedDate).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Achievements;

