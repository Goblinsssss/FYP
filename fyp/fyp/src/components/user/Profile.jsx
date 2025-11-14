import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { Trophy, Award, TrendingUp, User as UserIcon, Mail, Calendar, Sparkles, Edit } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Profile.css';
import '../../styles/LoadingSpinner.css';
import '../../styles/Common.css';

const Profile = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [userData, setUserData] = useState(null);
  const [achievements, setAchievements] = useState([]);
  const token = localStorage.getItem('token');
  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');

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
    fetchProfileData();
  }, []);

  const fetchProfileData = async () => {
    try {
      setLoading(true);

      // Fetch user achievements
      const achievementsResponse = await axios.get(`${API_BASE_URL}/user-achievements.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (achievementsResponse.data.success) {
        setAchievements(Array.isArray(achievementsResponse.data.earnedAchievements) ? achievementsResponse.data.earnedAchievements : []);
      }

      // Get user XP from progress API
      const progressResponse = await axios.get(`${API_BASE_URL}/user-progress.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (progressResponse.data.success) {
        const updatedUserData = {
          name: progressResponse.data.user?.name || storedUser.name || 'User',
          email: progressResponse.data.user?.email || storedUser.email || '',
          totalXP: progressResponse.data.user?.total_xp || 0,
          learningLevel: progressResponse.data.user?.learning_level || null,
          createdAt: progressResponse.data.user?.createdAt || '',
          profile_pic: progressResponse.data.user?.profile_pic || storedUser.profile_pic || null
        };
        setUserData(updatedUserData);
        
        // Also update localStorage with the latest data from API
        const updatedUser = {
          ...storedUser,
          name: progressResponse.data.user?.name || storedUser.name,
          email: progressResponse.data.user?.email || storedUser.email,
          learning_level: progressResponse.data.user?.learning_level !== undefined ? progressResponse.data.user?.learning_level : storedUser.learning_level,
          total_xp: progressResponse.data.user?.total_xp || storedUser.total_xp || 0,
          profile_pic: progressResponse.data.user?.profile_pic || storedUser.profile_pic
        };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        
        // Notify UserTopBar to update
        window.dispatchEvent(new CustomEvent('userLevelUpdated', { detail: updatedUser }));
      }
    } catch (err) {
      console.error('Error fetching profile data:', err);
      showToast('Failed to load profile data', 'error');
      // Use stored user data as fallback
      setUserData({
        name: storedUser.name || 'User',
        email: storedUser.email || '',
        totalXP: 0,
        learningLevel: 'Beginner'
      });
    } finally {
      setLoading(false);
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
              <p>Loading profile...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const earnedBadges = achievements.length;
  const hasGamificationData = userData && (userData.totalXP > 0 || earnedBadges > 0);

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
          title="My Profile"
          user={userData || storedUser}
          onLogout={onLogout}
        />

        {/* Content */}
        <div className="learning-content">
          {/* Profile Info Card */}
          <div className="profile-info-card">
            <div className="profile-avatar-large">
              {userData?.profile_pic ? (
                <img 
                  src={userData.profile_pic} 
                  alt="Profile" 
                  style={{ 
                    width: '100%', 
                    height: '100%', 
                    borderRadius: '50%', 
                    objectFit: 'cover' 
                  }} 
                />
              ) : (
                userData?.name?.charAt(0)?.toUpperCase() || 'U'
              )}
            </div>
            <div className="profile-details">
              <h2 className="profile-name">{userData?.name || 'User'}</h2>
              <div className="profile-meta">
                <div className="meta-item">
                  <Mail size={16} />
                  <span>{userData?.email || 'No email'}</span>
                </div>
                {userData?.createdAt && (
                  <div className="meta-item">
                    <Calendar size={16} />
                    <span>Joined {new Date(userData.createdAt).toLocaleDateString()}</span>
                  </div>
                )}
              </div>
              <button className="edit-profile-button" onClick={() => navigate('/edit-profile')}>
                <Edit size={16} />
                Edit Profile
              </button>
            </div>
          </div>

          {/* Gamification Status */}
          {!hasGamificationData ? (
            <div className="empty-gamification-state">
              <Trophy size={48} />
              <h3>Start learning to earn XP and unlock badges!</h3>
              <p>Complete quizzes and exercises to earn experience points and achievements.</p>
              <button className="cta-button" onClick={() => navigate('/quizzes')}>
                Start Learning
              </button>
            </div>
          ) : (
            <>
              {/* XP and Stats Section */}
              <div className="gamification-stats-grid">
                <div className="stat-card xp-card">
                  <div className="stat-icon">
                    <TrendingUp size={32} />
                  </div>
                  <div className="stat-content">
                    <p className="stat-label">Total Experience Points</p>
                    <h3 className="stat-value">{userData?.totalXP || 0} XP</h3>
                  </div>
                </div>

                <div className="stat-card badge-card">
                  <div className="stat-icon">
                    <Award size={32} />
                  </div>
                  <div className="stat-content">
                    <p className="stat-label">Badges Earned</p>
                    <h3 className="stat-value">{earnedBadges}</h3>
                  </div>
                </div>

                <div className="stat-card level-card">
                  <div className="stat-icon">
                    <UserIcon size={32} />
                  </div>
                  <div className="stat-content">
                    <p className="stat-label">Learning Level</p>
                    <h3 className="stat-value">{userData?.learningLevel || 'Beginner'}</h3>
                  </div>
                </div>
              </div>

              {/* Badge Collection Section */}
              {earnedBadges > 0 && (
                <div className="badges-section">
                  <div className="section-header">
                    <Trophy size={24} />
                    <h2>Earned Badges</h2>
                    <span className="badge-count">{earnedBadges} badge{earnedBadges !== 1 ? 's' : ''}</span>
                  </div>
                  <div className="badges-grid">
                    {achievements.map((achievement) => (
                      <div key={achievement.achievementID} className="badge-item earned-badge-card">
                        <div className="badge-icon-wrapper">
                          <img 
                            src={`http://localhost/FYPs/backend/${achievement.badgeIcon}`} 
                            alt={achievement.requirement}
                            className="badge-icon-image"
                            onError={(e) => {
                              e.target.style.display = 'none';
                              e.target.nextSibling.style.display = 'flex';
                            }}
                          />
                          <Award className="badge-fallback" size={48} style={{ display: 'none', color: '#f59e0b' }} />
                          <div className="badge-glow"></div>
                        </div>
                        <div className="badge-info">
                          <h4 className="badge-title">{achievement.requirement}</h4>
                          <p className="badge-description">{achievement.description}</p>
                          <div className="badge-footer">
                            {achievement.dateEarned && (
                              <span className="badge-date">
                                <Calendar size={12} style={{ display: 'inline', marginRight: '4px' }} />
                                Earned: {new Date(achievement.dateEarned).toLocaleDateString()}
                              </span>
                            )}
                            <div className="badge-xp">
                              <Sparkles size={12} />
                              <span>+{achievement.xpReward} XP</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* View Leaderboard CTA */}
              <div className="leaderboard-cta">
                <div className="cta-content">
                  <Trophy size={24} />
                  <div>
                    <h3>See Your Ranking</h3>
                    <p>Check your position on the leaderboard and compete with other learners!</p>
                  </div>
                </div>
                <button className="cta-button" onClick={() => navigate('/leaderboard')}>
                  View Leaderboard
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Profile;
