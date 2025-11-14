import React from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Home, User, Key, LogOut, PenTool, BookOpen, 
  Brain, Clock, Trophy, TrendingUp, Zap, Menu, X, Award, MessageSquare, Crown, Receipt
} from 'lucide-react';
import '../../styles/UserSidebar.css';

const UserSidebar = ({ sidebarOpen, setSidebarOpen, onLogout }) => {
  const navigate = useNavigate();
  const [showLogoutModal, setShowLogoutModal] = React.useState(false);

  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Home, path: '/' },
    { id: 'profile', label: 'My Profile', icon: User, path: '/profile' },
    { id: 'subscription', label: 'Subscription', icon: Crown, path: '/subscription' },
    { id: 'payment-history', label: 'Payment History', icon: Receipt, path: '/payment-history' },
    { id: 'grammar-checker', label: 'Grammar Checker', icon: PenTool, path: '/grammar-checker' },
    { id: 'learning-path', label: 'Learning Path', icon: BookOpen, path: '/learning-path' },
    { id: 'quizzes', label: 'Quizzes', icon: Brain, path: '/quizzes' },
    { id: 'progress', label: 'Progress', icon: TrendingUp, path: '/progress' },
    { id: 'achievements', label: 'Achievements', icon: Award, path: '/achievements' },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy, path: '/leaderboard' },
    { id: 'challenges', label: 'Challenges', icon: Clock, path: '/challenges' },
    { id: 'writing-assistant', label: 'Writing Assistant', icon: Zap, path: '/writing-assistant' },
    { id: 'feedback', label: 'Feedback', icon: MessageSquare, path: '/feedback' },
    { id: 'change-password', label: 'Change Password', icon: Key, path: '/edit-profile?tab=password' },
  ];

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = () => {
    setShowLogoutModal(false);
    onLogout();
    navigate('/login');
  };

  return (
    <>
      <aside className={`user-sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <button 
            className="sidebar-toggle" 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title={sidebarOpen ? "Close" : "Open"}
          >
            {sidebarOpen ? <Menu size={24} /> : <Menu size={24} />}
          </button>
          {sidebarOpen && <span className="sidebar-brand">OurGrammar</span>}
        </div>

        <nav className="sidebar-nav">
          {menuItems.slice(0, -1).map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className="nav-link"
                onClick={() => navigate(item.path)}
                title={item.label}
              >
                <Icon size={20} />
                {sidebarOpen && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {menuItems.slice(-1).map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className="nav-link"
                onClick={() => navigate(item.path)}
                title={item.label}
              >
                <Icon size={20} />
                {sidebarOpen && <span>{item.label}</span>}
              </button>
            );
          })}
          <button className="logout-btn" onClick={handleLogout}>
            <LogOut size={20} />
            {sidebarOpen && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Logout Modal */}
      {showLogoutModal && (
        <div className="logout-modal-overlay" onClick={() => setShowLogoutModal(false)}>
          <div className="logout-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Are you sure you want to log out?</h2>
            <p>You will need to log in again to access your learning dashboard.</p>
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
    </>
  );
};

export default UserSidebar;
