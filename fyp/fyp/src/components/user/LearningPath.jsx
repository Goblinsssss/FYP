import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { BookOpen, Lock, CheckCircle2, Zap, Bell, FilterX } from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/LearningPath.css';
import '../../styles/PaymentHistory.css';

const LearningPath = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [categories, setCategories] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All');
  const [userLevel, setUserLevel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Get user data from localStorage - use state so it can update dynamically
  const [user, setUser] = useState(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const userData = JSON.parse(userStr);
      // FIX: If learning_level is 'Beginner' but actually should be null, correct it
      if (userData.learning_level === 'Beginner') {
        // Force refresh from API to get the real value
        const token = localStorage.getItem('token');
        if (token) {
          axios.get(`${API_BASE_URL}/user-progress.php`, {
            headers: { 'Authorization': `Bearer ${token}` }
          }).then(response => {
            if (response.data.success && response.data.user) {
              const correctedUser = {
                ...userData,
                learning_level: response.data.user.learning_level
              };
              localStorage.setItem('user', JSON.stringify(correctedUser));
              setUser(correctedUser);
              setUserLevel(response.data.user.learning_level);
            }
          }).catch(err => {
            console.error('Failed to refresh user data:', err);
          });
        }
      }
      return userData;
    }
    return null;
  });

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  const LEVEL_HIERARCHY = {
    'All': -1,
    'Begineer': 0,
    'Intermediate': 1,
    'Advanced': 2
  };

  // Listen for localStorage changes (e.g., when user levels up)
  useEffect(() => {
    const handleLevelUpdate = (e) => {
      if (e.detail) {
        setUser(e.detail);
        setUserLevel(e.detail.learning_level || e.detail.userLevel || null);
      }
    };
    
    const intervalId = setInterval(() => {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const newUser = JSON.parse(userStr);
        setUser(newUser);
        setUserLevel(newUser.learning_level || newUser.userLevel || null);
      }
    }, 1000);
    
    window.addEventListener('userLevelUpdated', handleLevelUpdate);
    
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('userLevelUpdated', handleLevelUpdate);
    };
  }, []);

  useEffect(() => {
    fetchCategoriesAndUserLevel();
  }, []);

  const fetchCategoriesAndUserLevel = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
      const categoriesResponse = await axios.get(`${API_BASE_URL}/categories.php`, { headers: authHeaders });
      const exercisesResponse = await axios.get(`${API_BASE_URL}/exercises.php`, { headers: authHeaders });
      
      const storedUserLevel = user?.learning_level || user?.userLevel || null;
      setUserLevel(storedUserLevel);
      setCategories(Array.isArray(categoriesResponse.data) ? categoriesResponse.data : []);
      setExercises(Array.isArray(exercisesResponse.data) ? exercisesResponse.data : []);
    } catch (err) {
      showToast('Failed to load learning path', 'error');
      console.error('❌ Fetch error:', err);
      setCategories([]);
      setExercises([]);
    } finally {
      setLoading(false);
    }
  };

  const isLevelAccessible = (difficulty) => {
    const normalizedDifficulty = difficulty || 'Beginner';
    const normalizedUserLevel = userLevel || 'Beginner';
    const difficultyValue = LEVEL_HIERARCHY[normalizedDifficulty] ?? 0;
    const userValue = LEVEL_HIERARCHY[normalizedUserLevel] ?? 0;
    return difficultyValue <= userValue;
  };

  const getDifficultyColor = (difficulty) => {
    const normalized = (difficulty || '').toLowerCase();
    if (normalized.includes('beginn')) return '#10b981';
    if (normalized.includes('intermed')) return '#f59e0b';
    if (normalized.includes('advanc')) return '#ef4444';
    return '#6b7280';
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSelectedCategory('All');
    setSelectedDifficulty('All');
  };

  const categoryList = ['All', ...(Array.isArray(categories) ? categories.map(c => c.categoryName) : [])];
  
  // Check if user has no learning level (null, undefined, or invalid string values)
  const hasNoLevel = !userLevel || userLevel === 'null' || userLevel === 'undefined' || userLevel === 'N/A';
  
  console.log('🔍 DEBUG - User Level:', userLevel, '(type:', typeof userLevel, ')');
  console.log('🔍 DEBUG - Has No Level:', hasNoLevel);
  console.log('🔍 DEBUG - Total Exercises:', exercises.length);
  
  const filteredExercisesRaw = exercises.filter(exercise => {
    const categoryMatch = selectedCategory === 'All' || exercise.categoryName === selectedCategory;
    const difficultyMatch = selectedDifficulty === 'All' || exercise.difficultyLevel === selectedDifficulty;
    return categoryMatch && difficultyMatch && !exercise.isArchive;
  });
  
  console.log('🔍 DEBUG - After Category/Difficulty Filter:', filteredExercisesRaw.length);
  
  // If user has no learning level, show ONLY test exercises
  const exercisesToProcess = hasNoLevel 
    ? filteredExercisesRaw.filter(exercise => {
        const isTest = exercise.exerciseID === 'EXERAA00029' || 
                      exercise.categoryID === 'CAT0017' || 
                      exercise.difficultyLevel === 'All' ||
                      exercise.categoryName === 'Test' ||
                      (exercise.title && exercise.title.toLowerCase().includes('test'));
        
        if (isTest) {
          console.log('✅ TEST EXERCISE FOUND:', {
            id: exercise.exerciseID,
            title: exercise.title,
            category: exercise.categoryName,
            categoryID: exercise.categoryID,
            difficulty: exercise.difficultyLevel
          });
        }
        
        return isTest;
      })
    : filteredExercisesRaw;
  
  console.log('🔍 DEBUG - Exercises To Process:', exercisesToProcess.length);
  console.log('🔍 DEBUG - Test Exercises:', exercisesToProcess.map(e => ({ id: e.exerciseID, title: e.title })));
  
  // Regular filtering for users WITH a level
  const userLevelRank = LEVEL_HIERARCHY[userLevel] ?? 0;
  const withAccessMeta = exercisesToProcess.map(ex => {
    const diffRank = LEVEL_HIERARCHY[ex.difficultyLevel] ?? 0;
    // If backend already set isAccessible (including subscription check), trust it
    // Only apply frontend fallback if backend didn't provide these fields
    let isAccessible = ex.isAccessible;
    let accessReason = ex.accessReason || null;
    const isTest = ex.exerciseID === 'EXERAA00029' || ex.categoryID === 'CAT0017' || ex.difficultyLevel === 'All';
    
    // Only apply frontend level gate if backend didn't already block it
    if (isAccessible !== false && !isTest && diffRank > userLevelRank) {
      isAccessible = false;
      accessReason = 'difficulty_too_high';
    }
    
    // REMOVED: Subscription gate - backend already handles this with checkTierAccess
    // We trust the backend's isAccessible flag for subscription checks
    
    return { ...ex, isAccessible, accessReason, accessTier: ex.accessTier || 'free', userTier: ex.userSubscriptionTier || user?.subscriptionTier || 'free' };
  });
  // Exclude higher difficulty items entirely (except the test exercise), keep subscription-locked to show upgrade
  const excludedDifficulty = withAccessMeta.filter(e => e.accessReason === 'difficulty_too_high' && e.exerciseID !== 'EXERAA00029');
  const visibleList = withAccessMeta.filter(e => e.exerciseID === 'EXERAA00029' || e.accessReason !== 'difficulty_too_high');
  // Sort: accessible first (free then premium/pro) then locked (free-level locks, then higher tier locks)
  const sortedExercises = visibleList.sort((a,b) => {
    if (a.isAccessible !== b.isAccessible) return a.isAccessible ? -1 : 1;
    // Both accessible: order by tier weight then difficulty rank then title
    const tierWeight = { free:0, premium:1, pro:2 };
    const atw = tierWeight[a.accessTier] ?? 99;
    const btw = tierWeight[b.accessTier] ?? 99;
    if (atw !== btw) return atw - btw;
    const aDiff = LEVEL_HIERARCHY[a.difficultyLevel] ?? 0;
    const bDiff = LEVEL_HIERARCHY[b.difficultyLevel] ?? 0;
    if (aDiff !== bDiff) return aDiff - bDiff;
    return a.title.localeCompare(b.title);
  });
  // Removed verbose console logs
  const filteredExercises = sortedExercises;

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading your learning path...</p>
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
          title="My Learning Path"
          user={user}
          onLogout={onLogout}
        />

        {/* Content */}
        <div className="learning-content">
          {/* Progress Card */}
          <div className="progress-card">
            <BookOpen size={32} />
            <div>
              <h3>Current Level: <span className="level-badge">{userLevel || 'N/A'}</span></h3>
              {hasNoLevel ? (
                <p>Complete the test to get your learning level assigned. Current XP: {user?.total_xp || 0}</p>
              ) : (
                <p>You can access all {userLevel} and below exercises. Complete courses to unlock higher levels! Current XP: {user?.total_xp || 0}</p>
              )}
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
                  {categoryList.map((category) => (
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
            <h2>{filteredExercises.length} {filteredExercises.length === 1 ? 'Exercise' : 'Exercises'} Available</h2>
          </div>

          {/* Exercises Grid */}
          {filteredExercises.length === 0 ? (
            <div className="empty-state">
              <BookOpen size={64} />
              <h2>No Exercises Found</h2>
              <p>Try selecting a different category or check back later!</p>
            </div>
          ) : (
            <div className="exercise-grid">
              {filteredExercises.map((exercise) => {
                // Use isAccessible from backend, or fall back to frontend level check
                const isAccessible = exercise.isAccessible !== undefined ? exercise.isAccessible : isLevelAccessible(exercise.difficultyLevel);
                // per-card log removed to reduce noise
                
                return (
                  <div
                    key={exercise.exerciseID}
                    className={`exercise-card ${isAccessible ? 'accessible' : 'locked'} ${!isAccessible ? 'grey-locked' : ''}`}
                    onClick={() => {
                      if (isAccessible) {
                        navigate(`/topic/${exercise.exerciseID}`);
                      } else if (exercise.accessReason === 'subscription_required') {
                        navigate('/subscription');
                      }
                    }}
                  >
                    <div className="card-header-badges">
                      <span 
                        className="difficulty-badge"
                        style={{ backgroundColor: getDifficultyColor(exercise.difficultyLevel) }}
                      >
                        {exercise.difficultyLevel}
                      </span>
                      <span className="category-badge">{exercise.categoryName}</span>
                    </div>

                    <div className="card-content">
                      <h3 className="card-title">
                        {exercise.title}
                        {!isAccessible && <Lock size={18} />}
                      </h3>

                      <div className="card-stats">
                        <div className="stat">
                          <Zap size={16} />
                          <span>{exercise.exerciseType}</span>
                        </div>
                        <div className="stat">
                          <CheckCircle2 size={16} />
                          <span>{exercise.totalQuestions} questions</span>
                        </div>
                      </div>
                    </div>

                    <button 
                      className="card-action"
                      disabled={false}
                    >
                      {isAccessible
                        ? (exercise.hasAttempted ? 'Retry Exercise' : 'Start Exercise')
                        : (exercise.accessReason === 'subscription_required' 
                          ? `Upgrade to ${exercise.requiredTier === 'pro' ? 'Pro' : 'Premium'}` 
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

export default LearningPath;
