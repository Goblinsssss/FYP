import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import Pagination from '../shared/Pagination';
import { Trophy, Award, TrendingUp, Medal, Crown } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Leaderboard.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';

const Leaderboard = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [leaderboard, setLeaderboard] = useState([]);
  const [currentUserRank, setCurrentUserRank] = useState(null);
  const [activeTab, setActiveTab] = useState('xp'); // 'xp' or 'badges'
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState(null);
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
    fetchLeaderboard();
  }, [activeTab, currentPage]);

  const fetchLeaderboard = async () => {
    try {
      setLoading(true);
      
      const response = await axios.get(`${API_BASE_URL}/leaderboard.php?type=${activeTab}&page=${currentPage}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.data.success) {
        setLeaderboard(Array.isArray(response.data.leaderboard) ? response.data.leaderboard : []);
        setCurrentUserRank(response.data.currentUserRank || null);
        setPagination(response.data.pagination || null);
      } else {
        showToast(response.data.error || 'Failed to load leaderboard', 'error');
        setLeaderboard([]);
      }
    } catch (err) {
      console.error('Error fetching leaderboard:', err);
      showToast('Failed to load leaderboard', 'error');
      setLeaderboard([]);
    } finally {
      setLoading(false);
    }
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setCurrentPage(1); // Reset to first page when switching tabs
  };

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getRankIcon = (rank) => {
    if (rank === 1) return <Crown className="rank-icon gold" size={24} />;
    if (rank === 2) return <Medal className="rank-icon silver" size={24} />;
    if (rank === 3) return <Medal className="rank-icon bronze" size={24} />;
    return <span className="rank-number">{rank}</span>;
  };

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="learning-content">
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading the leaderboard...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const displayLeaderboard = leaderboard;
  const topThree = currentPage === 1 ? displayLeaderboard.filter(u => u.rank <= 3) : [];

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
          title="Leaderboard"
          user={user}
          onLogout={onLogout}
          actions={
            <button 
              className="refresh-btn" 
              onClick={fetchLeaderboard}
              title="Refresh leaderboard"
              style={{
                background: '#1e3c72',
                color: 'white',
                border: 'none',
                padding: '8px 16px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '14px',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => e.target.style.background = '#2a5298'}
              onMouseLeave={(e) => e.target.style.background = '#1e3c72'}
            >
              Refresh
            </button>
          }
        />

        {/* Content */}
        <div className="learning-content">
          {/* Leaderboard Header */}
          <div className="leaderboard-header">
            <Trophy className="header-icon" size={32} />
            <div>
              <h2>Top Learners</h2>
              <p>{activeTab === 'xp' ? 'Ranked by experience points (XP)' : 'Ranked by badges earned'}</p>
            </div>
            {currentUserRank && (
              <div className="user-rank-badge">
                Your Rank: <strong>#{currentUserRank}</strong>
              </div>
            )}
          </div>

          {/* Tabs */}
          <div className="leaderboard-tabs">
            <button
              className={`leaderboard-tab ${activeTab === 'xp' ? 'active' : ''}`}
              onClick={() => handleTabChange('xp')}
            >
              <TrendingUp size={20} />
              <span>XP Leaderboard</span>
            </button>
            <button
              className={`leaderboard-tab ${activeTab === 'badges' ? 'active' : ''}`}
              onClick={() => handleTabChange('badges')}
            >
              <Award size={20} />
              <span>Badges Leaderboard</span>
            </button>
          </div>

          {/* Leaderboard Table */}
          {displayLeaderboard.length === 0 ? (
            <div className="empty-state">
              <Trophy size={48} />
              <p>No users found on the leaderboard yet.</p>
            </div>
          ) : (
            <div className="leaderboard-container">
              <div className="leaderboard-table">
                {/* Top 3 Podium - Only show on first page */}
                {currentPage === 1 && topThree.length > 0 && (
                  <div className="podium-section">
                    {[2, 1, 3].map(rank => {
                      const user = displayLeaderboard.find(u => u.rank === rank);
                      if (!user) return null;
                      const position = rank === 1 ? '1st' : rank === 2 ? '2nd' : '3rd';
                      const isTop = user.rank === 1;
                      return (
                        <div 
                          key={user.userID} 
                          className={`podium-item ${isTop ? 'first' : ''} ${user.isCurrentUser ? 'current-user' : ''}`}
                        >
                          <div className="podium-rank">{position}</div>
                          <div className="podium-content">
                            {getRankIcon(user.rank)}
                            <div className="podium-name">{user.name}</div>
                            <div className="podium-stats">
                              <span className="podium-xp">{user.totalXP.toLocaleString()} XP</span>
                              {user.badgeCount > 0 && (
                                <span className="podium-badges">
                                  <Award size={14} /> {user.badgeCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Leaderboard List */}
                <div className="leaderboard-list">
                  {displayLeaderboard.map((user) => (
                    <div 
                      key={user.userID} 
                      className={`leaderboard-row ${user.isCurrentUser ? 'current-user-row' : ''}`}
                    >
                      <div className="rank-cell">
                        {getRankIcon(user.rank)}
                      </div>
                      <div className="user-cell">
                        <div className="user-info">
                          <span className="user-name">{user.name}</span>
                          {user.isCurrentUser && (
                            <span className="current-user-badge">You</span>
                          )}
                        </div>
                        <span className="user-level">{user.learningLevel}</span>
                      </div>
                      {activeTab === 'xp' ? (
                        <>
                          <div className="xp-cell">
                            <TrendingUp size={16} />
                            <span>{user.totalXP.toLocaleString()} XP</span>
                          </div>
                          <div className="badge-cell">
                            <Award size={16} />
                            <span>{user.badgeCount} badge{user.badgeCount !== 1 ? 's' : ''}</span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="badge-cell main-stat">
                            <Award size={16} />
                            <span>{user.badgeCount} badge{user.badgeCount !== 1 ? 's' : ''}</span>
                          </div>
                          <div className="xp-cell">
                            <TrendingUp size={16} />
                            <span>{user.totalXP.toLocaleString()} XP</span>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Pagination - Show for both XP and Badges leaderboards */}
              {pagination && pagination.totalPages >= 1 && (
                <Pagination
                  currentPage={pagination.currentPage}
                  totalPages={pagination.totalPages}
                  totalItems={pagination.totalItems}
                  itemsPerPage={pagination.itemsPerPage}
                  onPageChange={handlePageChange}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Leaderboard;
