import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { 
  CheckCircle, TrendingUp, Trophy, Brain,
  Clock, PenTool, Repeat, BookOpen, Zap, Bell
} from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Dashboard.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';

const Dashboard = ({ user, onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loginStreak, setLoginStreak] = useState(0);
  const [loading, setLoading] = useState(true);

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
    fetchLoginStreak();
  }, []);

  const fetchLoginStreak = async () => {
    setLoading(true);
    try {
      // Get fresh token from localStorage each time
      const token = localStorage.getItem('token');
      
      console.log('Dashboard: Fetching user progress with token:', token ? `${token.substring(0, 20)}...` : 'NO TOKEN');
      
      if (!token) {
        console.error('Dashboard: No token found in localStorage');
        showToast('Please login again', 'error');
        setLoading(false);
        return;
      }

      const response = await axios.get(`${API_BASE_URL}/user-progress.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.data.success) {
        setLoginStreak(response.data.loginStreak || 0);
      }
    } catch (err) {
      console.error('Error fetching login streak:', err);
      console.error('Response data:', err.response?.data);
      console.error('Response status:', err.response?.status);
      showToast('Failed to load dashboard data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const tools = [
    {
      id: 'grammar-checker',
      title: 'Grammar Checker',
      icon: PenTool,
      description: 'Instantly detect and fix grammar issues with AI-powered suggestions.',
      color: '#3b82f6',
      path: '/grammar-checker'
    },
    {
      id: 'paraphraser',
      title: 'Paraphraser',
      icon: Repeat,
      description: 'Reword your text while keeping the original meaning intact.',
      color: '#8b5cf6',
      path: '/paraphraser'
    },
    {
      id: 'learning-path',
      title: 'Learn Grammar',
      icon: BookOpen,
      description: 'Explore grammar lessons, quizzes, and tips to improve your writing.',
      color: '#10b981',
      path: '/learning-path'
    }
  ];

  const quickStats = [
    { label: 'Lessons Completed', value: '12', icon: CheckCircle, color: '#10b981' },
    { label: 'Quiz Score', value: '85%', icon: Brain, color: '#f59e0b' },
    { label: 'Login Streak', value: `${loginStreak} day${loginStreak !== 1 ? 's' : ''}`, icon: TrendingUp, color: '#3b82f6' },
    { label: 'Achievements', value: '5', icon: Trophy, color: '#8b5cf6' }
  ];

  if (loading) {
    return (
      <div className="user-page-layout">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="user-page-content">
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Loading your dashboard...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="user-dashboard">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />

      {/* Main Content */}
      <main className="user-main">
        {/* Toast Notification */}
        {toast.show && (
          <div className={`toast-notification toast-${toast.type}`}>
            {toast.message}
          </div>
        )}

        <UserTopBar
          title={`Welcome back, ${user?.name || 'Student'}! 👋`}
          user={user}
          onLogout={onLogout}
        />

        {/* Content */}
        <div className="user-content">
          {/* Quick Stats */}
          <section className="quick-stats">
            {quickStats.map((stat, index) => {
              const Icon = stat.icon;
              return (
                <div key={index} className="stat-item">
                  <div className="stat-icon" style={{ background: `${stat.color}20` }}>
                    <Icon size={24} style={{ color: stat.color }} />
                  </div>
                  <div className="stat-details">
                    <span className="stat-label">{stat.label}</span>
                    <span className="stat-value">{stat.value}</span>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Main Tools */}
          <section className="tools-section">
            <h2>Your Learning Tools</h2>
            <div className="tools-grid">
              {tools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <div 
                    key={tool.id} 
                    className="tool-card"
                    onClick={() => navigate(tool.path)}
                    style={{ borderTopColor: tool.color }}
                  >
                    <div className="tool-icon" style={{ background: `${tool.color}15` }}>
                      <Icon size={32} style={{ color: tool.color }} />
                    </div>
                    <h3>{tool.title}</h3>
                    <p>{tool.description}</p>
                    <button className="tool-btn" style={{ background: tool.color }}>
                      Start Now
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Additional Features Grid */}
          <section className="features-section">
            <h2>More Features</h2>
            <div className="features-grid">
              <div className="feature-card" onClick={() => navigate('/quizzes')}>
                <Brain size={28} />
                <h4>Take a Quiz</h4>
                <p>Test your knowledge</p>
              </div>
              <div className="feature-card" onClick={() => navigate('/progress')}>
                <TrendingUp size={28} />
                <h4>View Progress</h4>
                <p>Track your improvement</p>
              </div>
              <div className="feature-card" onClick={() => navigate('/leaderboard')}>
                <Trophy size={28} />
                <h4>Leaderboard</h4>
                <p>See your rank</p>
              </div>
              <div className="feature-card" onClick={() => navigate('/challenges')}>
                <Clock size={28} />
                <h4>Challenges</h4>
                <p>Complete weekly or monthly challenges</p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

export default Dashboard;


