import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { Brain, Trophy, Clock, ChevronRight, Bell, FilterX, Lock } from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/LearningPath.css';
import '../../styles/PaymentHistory.css';
import '../../styles/Common.css';

// Level hierarchy for access control
const LEVEL_HIERARCHY = {
  'Beginner': 0,
  'Intermediate': 1,
  'Advanced': 2,
};

const Quizzes = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [quizzes, setQuizzes] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All');
  const [toast, setToast] = useState({ show: false, message: '', type: '' });
  
  // Get user data from localStorage - use state so it can update dynamically
  const [user, setUser] = useState(() => {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  });

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    fetchQuizzes();
    fetchCategories();
  }, []);

  // Listen for localStorage changes (e.g., when user levels up)
  useEffect(() => {
    const intervalId = setInterval(() => {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const newUser = JSON.parse(userStr);
        setUser(newUser);
      }
    }, 1000); // Check every second

    return () => clearInterval(intervalId);
  }, []);

  const fetchQuizzes = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_BASE_URL}/quizzes.php`, {
        headers: token ? {
          'Authorization': `Bearer ${token}`
        } : {}
      });
      const quizzesData = Array.isArray(response.data) ? response.data : [];
      const activeQuizzes = quizzesData.filter(quiz => quiz.isArchive === 0);
      setQuizzes(activeQuizzes);
    } catch (err) {
      console.error('Failed to fetch quizzes:', err);
      showToast('Failed to load quizzes', 'error');
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/categories.php`);
      if (response.data && Array.isArray(response.data)) {
        setAllCategories(response.data.map(cat => cat.categoryName || cat.name));
      }
    } catch (err) {
      console.error('Failed to fetch categories:', err);
      // Silently fail - we can fall back to quiz categories
    }
  };

  const getDifficultyColor = (difficulty) => {
    const normalized = (difficulty || '').toLowerCase();
    if (normalized.includes('beginn')) return '#10b981';
    if (normalized.includes('intermed')) return '#f59e0b';
    if (normalized.includes('advanc')) return '#ef4444';
    return '#6b7280';
  };

  const formatDuration = (seconds) => {
    const total = Number(seconds) || 0;
    if (total <= 0) return null;
    if (total < 60) return `${total}s`;
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return secs === 0 ? `${mins} min` : `${mins} min ${secs}s`;
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSelectedCategory('All');
    setSelectedDifficulty('All');
  };

  // Get unique categories - combine from category table and quizzes
  const quizCategories = [...new Set(quizzes.map(q => q.categoryName).filter(Boolean))];
  const combinedCategories = [...new Set([...allCategories, ...quizCategories])].sort();
  const categories = ['All', ...combinedCategories];

  // Get user level
  const userLevel = user?.learning_level || null;
  const hasNoLevel = !userLevel || userLevel === 'null' || userLevel === 'undefined' || userLevel === 'N/A';

  // If user has no level, show NOTHING (no quizzes available until they complete test)
  const filteredQuizzesRaw = hasNoLevel 
    ? []  // Empty array - no quizzes for users without level
    : quizzes.filter(q => {
        const categoryMatch = selectedCategory === 'All' || q.categoryName === selectedCategory;
        const difficultyMatch = selectedDifficulty === 'All' || q.difficultyLevel === selectedDifficulty;
        return categoryMatch && difficultyMatch && !q.isArchive;
      });

  // Enforce level filtering: hide higher level from accessible set but keep locked at end (SAME AS LEARNINGPATH)
  const userLevelRank = LEVEL_HIERARCHY[userLevel] ?? 0;
  const withAccessMeta = filteredQuizzesRaw.map(quiz => {
    const diffRank = LEVEL_HIERARCHY[quiz.difficultyLevel] ?? 0;
    // If backend already set isAccessible (including subscription check), trust it
    // Only apply frontend fallback if backend didn't provide these fields
    let isAccessible = quiz.isAccessible;
    let accessReason = quiz.accessReason || null;
    
    // Only apply frontend level gate if backend didn't already block it
    if (isAccessible !== false && diffRank > userLevelRank) {
      isAccessible = false;
      accessReason = 'difficulty_too_high';
    }
    
    // REMOVED: Subscription gate - backend already handles this with checkTierAccess
    // We trust the backend's isAccessible flag for subscription checks
    
    return { ...quiz, isAccessible, accessReason, requiredTier: quiz.requiredTier || 'free', userTier: quiz.userSubscriptionTier || user?.subscriptionTier || 'free' };
  });

  // Exclude higher difficulty items entirely, keep subscription-locked to show upgrade (SAME AS LEARNINGPATH)
  const excludedDifficulty = withAccessMeta.filter(q => q.accessReason === 'difficulty_too_high');
  const visibleList = withAccessMeta.filter(q => q.accessReason !== 'difficulty_too_high');

  // Sort: accessible first (free then premium/pro) then locked (SAME AS LEARNINGPATH)
  const sortedQuizzes = visibleList.sort((a, b) => {
    if (a.isAccessible !== b.isAccessible) return a.isAccessible ? -1 : 1;
    // Both accessible: order by tier weight then difficulty rank then title
    const tierWeight = { free: 0, premium: 1, pro: 2 };
    const atw = tierWeight[a.requiredTier] ?? 99;
    const btw = tierWeight[b.requiredTier] ?? 99;
    if (atw !== btw) return atw - btw;
    const aDiff = LEVEL_HIERARCHY[a.difficultyLevel] ?? 0;
    const bDiff = LEVEL_HIERARCHY[b.difficultyLevel] ?? 0;
    if (aDiff !== bDiff) return aDiff - bDiff;
    return a.title.localeCompare(b.title);
  });

  const filteredQuizzes = sortedQuizzes;

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading quizzes...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      
      <div className="user-page-content">
        {/* Toast */}
        {toast.show && (
          <div className={`toast-notification toast-${toast.type}`}>
            {toast.message}
          </div>
        )}

        <UserTopBar
          title="Quizzes"
          user={user}
          onLogout={onLogout}
        />

        {/* Content */}
        <div className="learning-content">
          {/* User Level Info Card */}
          <div className="progress-card">
            <Trophy size={32} style={{ color: '#f59e0b' }} />
            <div>
              <h3>Your Level: <span className="level-badge">{userLevel || 'N/A'}</span></h3>
              <p>{hasNoLevel ? 'Complete the test to unlock quizzes!' : `Keep taking quizzes to earn XP and level up! Current XP: ${user?.total_xp || 0}`}</p>
            </div>
          </div>

          {/* Category & Difficulty Filter */}
          <div className="filters-wrapper">
            <div className="search-filter-container">
              <div className="filter-item filter-compact">
                <label>Category:</label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-item filter-compact">
                <label>Difficulty:</label>
                <select
                  value={selectedDifficulty}
                  onChange={(e) => setSelectedDifficulty(e.target.value)}
                >
                  <option value="All">All Levels</option>
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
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

          {/* Section Header */}
          <div className="section-header">
            <h2>{filteredQuizzes.length} {filteredQuizzes.length === 1 ? 'Quiz' : 'Quizzes'} Available</h2>
          </div>

          {/* Quizzes Grid */}
          {filteredQuizzes.length === 0 ? (
            <div className="empty-state">
              <Brain size={64} />
              <h2>No Quizzes Available</h2>
              <p>Check back later for new quizzes!</p>
            </div>
          ) : (
            <div className="exercise-grid">
              {filteredQuizzes.map((quiz) => {
                // Use isAccessible from backend, or fall back to frontend level check
                const isAccessible = quiz.isAccessible !== undefined ? quiz.isAccessible : true;
                
                return (
                  <div
                    key={quiz.quizID}
                    className={`exercise-card ${isAccessible ? 'accessible' : 'locked'} ${!isAccessible ? 'grey-locked' : ''}`}
                    onClick={() => {
                      if (isAccessible) {
                        navigate(`/quiz/${quiz.quizID}`);
                      } else if (quiz.accessReason === 'subscription_required') {
                        navigate('/subscription');
                      }
                    }}
                  >
                    <div className="card-header-badges">
                      <span
                        className="difficulty-badge"
                        style={{ backgroundColor: getDifficultyColor(quiz.difficultyLevel) }}
                      >
                        {quiz.difficultyLevel}
                      </span>
                      <span className="category-badge">{quiz.categoryName}</span>
                    </div>

                    <div className="card-content">
                      <h3 className="card-title">
                        {quiz.title}
                        {!isAccessible && <Lock size={18} />}
                      </h3>

                      <div className="card-stats">
                        <div className="stat">
                          <Brain size={16} />
                          <span>{quiz.totalQuestions} questions</span>
                        </div>
                        <div className="stat">
                          <Trophy size={16} />
                          <span>{quiz.xpReward} XP</span>
                        </div>
                        {quiz.timeLimit > 0 && (
                          <div className="stat">
                            <Clock size={16} />
                            <span>{formatDuration(quiz.timeLimit)}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <button 
                      className="card-action"
                      disabled={false}
                    >
                      {isAccessible
                        ? 'Start Quiz'
                        : (quiz.accessReason === 'subscription_required' 
                          ? `Upgrade to ${quiz.requiredTier === 'pro' ? 'Pro' : 'Premium'}` 
                          : 'Locked')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Quizzes;
