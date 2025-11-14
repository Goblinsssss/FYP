import React, { useState, useEffect } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, Users, FileText, Trophy, MessageSquare, 
  Settings, BarChart3, Menu, LogOut, User, Bell,
  TrendingUp, Activity, BookOpen, Award, Target, PieChart, ClipboardList,
  ChevronDown, ChevronRight, Shield
} from 'lucide-react';
import UserManagement from './UserManagement';
import ContentManagement from './ContentManagement';
import QuizManagement from './QuizManagement';
import GamificationManagement from './GamificationManagement';
import FeedbackManagement from './FeedbackManagement';
import CompletionStats from './CompletionStats';
import ActivityDashboard from './ActivityDashboard';
import GrammarTrend from './GrammarTrend';
import SettingsPage from './Settings';
import AdminManagement from './AdminManagement';
import '../../styles/AdminDashboard.css';

const AdminDashboard = ({ user, onLogout }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [contentDrawerOpen, setContentDrawerOpen] = useState(false);
  const [analyticsDrawerOpen, setAnalyticsDrawerOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // Get user role from localStorage
  const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
  const userRole = storedUser.role || 'admin';
  const isSuperAdmin = userRole === 'super_admin';

  // Get active view from URL
  const getActiveView = () => {
    const path = location.pathname.replace('/admin/', '').replace('/admin', '');
    return path || 'dashboard';
  };

  const activeView = getActiveView();

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = () => {
    setShowLogoutModal(false);
    onLogout();
  };

  const allMenuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'User Management', icon: Users },
    // Admins - Only visible to super_admin
    ...(isSuperAdmin ? [{ id: 'admins', label: 'Admin Management', icon: Shield }] : []),
    { 
      id: 'content-drawer', 
      label: 'Content Management', 
      icon: FileText,
      isDrawer: true,
      subItems: [
        { id: 'exercises', label: 'Exercise Management', icon: FileText },
        { id: 'quizzes', label: 'Quiz Management', icon: ClipboardList }
      ]
    },
    { id: 'gamification', label: 'Gamification', icon: Trophy },
    { id: 'feedback', label: 'Feedback', icon: MessageSquare },
    { 
      id: 'analytics-drawer', 
      label: 'Analytics', 
      icon: BarChart3,
      isDrawer: true,
      subItems: [
        { id: 'completion-stats', label: 'Completion Statistics', icon: PieChart },
        { id: 'activity-dashboard', label: 'Activity Dashboard', icon: Activity },
        { id: 'grammar-trends', label: 'Grammar Trends', icon: TrendingUp }
      ]
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const menuItems = allMenuItems;

  const stats = [
    { label: 'Total Users', value: '2,500', icon: Users, color: '#3b82f6', trend: '+12%' },
    { label: 'Active Today', value: '129.50', icon: Activity, color: '#10b981', trend: '+8%' },
    { label: 'Total Lessons', value: '1,805', icon: BookOpen, color: '#f59e0b', trend: '+5%' },
    { label: 'Feedbacks', value: '54', icon: MessageSquare, color: '#8b5cf6', trend: '+15%' }
  ];

  const recentActivities = [
    { user: 'John Doe', action: 'Completed lesson: Present Tense', time: '2 mins ago' },
    { user: 'Jane Smith', action: 'Achieved new badge: Grammar Master', time: '15 mins ago' },
    { user: 'Mike Johnson', action: 'Submitted feedback', time: '1 hour ago' },
    { user: 'Sarah Williams', action: 'Started new learning path', time: '2 hours ago' },
    { user: 'David Brown', action: 'Completed quiz with 95% score', time: '3 hours ago' },
  ];

  const popularTopics = [
    { name: 'Present Tense', learners: 386, progress: 85 },
    { name: 'Past Tense', learners: 128, progress: 65 },
    { name: 'Future Tense', learners: 588, progress: 92 },
    { name: 'Conditionals', learners: 978, progress: 78 },
  ];

  const renderDashboardContent = () => (
    <>
      <div className="stats-grid">
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div key={index} className="stat-card">
              <div className="stat-icon" style={{ background: `${stat.color}15` }}>
                <Icon size={24} style={{ color: stat.color }} />
              </div>
              <div className="stat-content">
                <h3>{stat.label}</h3>
                <div className="stat-value-row">
                  <p className="stat-value">{stat.value}</p>
                  <span className="stat-trend positive">{stat.trend}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="dashboard-grid">
        {/* Social Media Stats */}
        <div className="social-stats-card">
          <h3>Social Media Engagement</h3>
          <div className="social-grid">
            <div className="social-item facebook">
              <div className="social-icon">f</div>
              <div className="social-info">
                <span className="social-count">39k</span>
                <span className="social-label">Friends</span>
              </div>
            </div>
            <div className="social-item twitter">
              <div className="social-icon">t</div>
              <div className="social-info">
                <span className="social-count">12k</span>
                <span className="social-label">Tweets</span>
              </div>
            </div>
            <div className="social-item linkedin">
              <div className="social-icon">in</div>
              <div className="social-info">
                <span className="social-count">68k</span>
                <span className="social-label">Followers</span>
              </div>
            </div>
            <div className="social-item google">
              <div className="social-icon">G+</div>
              <div className="social-info">
                <span className="social-count">365</span>
                <span className="social-label">Circles</span>
              </div>
            </div>
          </div>
          <div className="social-details">
            <div className="social-detail-item">
              <span className="detail-label">Friends</span>
              <span className="detail-value">396</span>
            </div>
            <div className="social-detail-item">
              <span className="detail-label">Tweets</span>
              <span className="detail-value">450</span>
            </div>
            <div className="social-detail-item">
              <span className="detail-label">Likes</span>
              <span className="detail-value">67</span>
            </div>
          </div>
        </div>

        {/* Popular Topics */}
        <div className="popular-topics-card">
          <h3>Popular Grammar Topics</h3>
          <div className="topics-list">
            {popularTopics.map((topic, index) => (
              <div key={index} className="topic-item">
                <div className="topic-header">
                  <span className="topic-name">{topic.name}</span>
                  <span className="topic-learners">{topic.learners} learners</span>
                </div>
                <div className="topic-progress-bar">
                  <div 
                    className="topic-progress-fill" 
                    style={{ width: `${topic.progress}%` }}
                  ></div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="recent-activity-card">
          <h3>Recent Activity</h3>
          <div className="activity-list">
            {recentActivities.map((activity, index) => (
              <div key={index} className="activity-item">
                <div className="activity-avatar">
                  {activity.user.charAt(0)}
                </div>
                <div className="activity-content">
                  <p className="activity-user">{activity.user}</p>
                  <p className="activity-action">{activity.action}</p>
                  <span className="activity-time">{activity.time}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="quick-actions-card">
          <h3>Quick Actions</h3>
          <div className="quick-actions-grid">
            <button className="quick-action-btn" onClick={() => setActiveView('users')}>
              <Users size={24} />
              <span>Add User</span>
            </button>
            <button className="quick-action-btn" onClick={() => setActiveView('exercises')}>
              <FileText size={24} />
              <span>New Lesson</span>
            </button>
            <button className="quick-action-btn" onClick={() => setActiveView('gamification')}>
              <Award size={24} />
              <span>Create Badge</span>
            </button>
            <button className="quick-action-btn" onClick={() => {
              setAnalyticsDrawerOpen(true);
              setActiveView('completion-stats');
            }}>
              <PieChart size={24} />
              <span>View Reports</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );

  const renderContent = () => {
    switch(activeView) {
      case 'dashboard':
        return renderDashboardContent();
      case 'users':
        return <UserManagement />;
      case 'exercises':
        return <ContentManagement onSessionExpired={onLogout} />;
      case 'quizzes':
        return <QuizManagement onSessionExpired={onLogout} />;
      case 'gamification':
        return <GamificationManagement onSessionExpired={onLogout} />;
      case 'feedback':
        return <FeedbackManagement onSessionExpired={onLogout} />;
      case 'completion-stats':
        return <CompletionStats />;
      case 'activity-dashboard':
        return <ActivityDashboard />;
      case 'grammar-trends':
        return <GrammarTrend />;
      case 'settings':
        return <SettingsPage onSessionExpired={onLogout} />;
      default:
        return renderDashboardContent();
    }
  };

  return (
    <div className="admin-layout">
      {/* Sidebar */}
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <button className="sidebar-toggle" onClick={() => setSidebarOpen(!sidebarOpen)}>
            <Menu size={24} />
          </button>
          {sidebarOpen && (
            <div className="sidebar-logo">
              <span>OurGrammar</span>
            </div>
          )}
        </div>

        <nav className="sidebar-nav">
          {menuItems.map(item => {
            const Icon = item.icon;
            
            // Handle drawer items with sub-menu
            if (item.isDrawer) {
              const isContentDrawer = item.id === 'content-drawer';
              const isAnalyticsDrawer = item.id === 'analytics-drawer';
              const drawerOpen = isContentDrawer ? contentDrawerOpen : analyticsDrawerOpen;
              const setDrawerOpen = isContentDrawer ? setContentDrawerOpen : setAnalyticsDrawerOpen;
              
              // Check if any sub-item is active
              const isDrawerActive = item.subItems.some(subItem => activeView === subItem.id);
              
              return (
                <div key={item.id} className="nav-drawer">
                  <button
                    className={`nav-item ${isDrawerActive ? 'active' : ''}`}
                    onClick={() => setDrawerOpen(!drawerOpen)}
                    title={item.label}
                  >
                    <Icon size={20} />
                    {sidebarOpen && (
                      <>
                        <span>{item.label}</span>
                        {drawerOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </>
                    )}
                  </button>
                  
                  {/* Sub-menu items - show when drawer is open */}
                  {drawerOpen && (
                    <div className="nav-drawer-content">
                      {item.subItems.map(subItem => {
                        const SubIcon = subItem.icon;
                        return (
                          <button
                            key={subItem.id}
                            className={`nav-item nav-subitem ${activeView === subItem.id ? 'active' : ''}`}
                            onClick={() => navigate(`/admin/${subItem.id}`)}
                            title={subItem.label}
                          >
                            <SubIcon size={18} />
                            {sidebarOpen && <span>{subItem.label}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }
            
            // Regular menu items
            return (
              <button
                key={item.id}
                className={`nav-item ${activeView === item.id ? 'active' : ''}`}
                onClick={() => navigate(`/admin/${item.id}`)}
                title={item.label}
              >
                <Icon size={20} />
                {sidebarOpen && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button className="nav-item logout-nav" onClick={handleLogout} title="Logout">
            <LogOut size={20} />
            {sidebarOpen && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="admin-main">
        {/* Top Bar */}
        <header className="admin-topbar">
          <div className="topbar-title">
            <h1>{(() => {
              // Check if it's a sub-item first
              const drawerItem = menuItems.find(item => item.isDrawer);
              if (drawerItem && drawerItem.subItems) {
                const subItem = drawerItem.subItems.find(sub => sub.id === activeView);
                if (subItem) return subItem.label;
              }
              // Otherwise, find the main menu item
              return menuItems.find(item => item.id === activeView)?.label || 'Dashboard';
            })()}</h1>
          </div>

          <div className="topbar-actions">
            <button className="topbar-icon-btn" title="Notifications">
              <Bell size={20} />
              <span className="notification-badge">3</span>
            </button>
            <div className="topbar-user" onClick={() => navigate('/admin/settings')} style={{ cursor: 'pointer' }}>
              <div className="user-avatar">
                <User size={20} />
              </div>
              <div className="user-info">
                <span className="user-name">{user?.name || 'Admin'}</span>
                <span className="user-role">Administrator</span>
              </div>
            </div>
          </div>
        </header>

        {/* Content Area */}
        <main className="admin-content">
          <Routes>
            <Route path="/" element={renderDashboardContent()} />
            <Route path="/dashboard" element={renderDashboardContent()} />
            <Route path="/users" element={<UserManagement />} />
            <Route path="/admins" element={<AdminManagement onSessionExpired={onLogout} />} />
            <Route path="/exercises" element={<ContentManagement onSessionExpired={onLogout} />} />
            <Route path="/quizzes" element={<QuizManagement onSessionExpired={onLogout} />} />
            <Route path="/gamification" element={<GamificationManagement onSessionExpired={onLogout} />} />
            <Route path="/feedback" element={<FeedbackManagement onSessionExpired={onLogout} />} />
            <Route path="/completion-stats" element={<CompletionStats />} />
            <Route path="/activity-dashboard" element={<ActivityDashboard />} />
            <Route path="/grammar-trends" element={<GrammarTrend />} />
            <Route path="/settings" element={<SettingsPage onSessionExpired={onLogout} />} />
          </Routes>
        </main>
      </div>

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <div className="logout-modal-overlay" onClick={() => setShowLogoutModal(false)}>
          <div className="logout-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Are you sure you want to log out?</h2>
            <p>Log out of OurGrammar as {user?.email || user?.name || 'Admin'}?</p>
            <div className="logout-modal-actions">
              <button className="logout-btn-primary" onClick={confirmLogout}>
                Log out
              </button>
              <button className="logout-btn-secondary" onClick={() => setShowLogoutModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;




