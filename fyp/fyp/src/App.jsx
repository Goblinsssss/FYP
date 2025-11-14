import { useState, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import Toast from './components/common/Toast'
import AuthContainer from './components/auth/AuthContainer'
import ResetPassword from './components/auth/ResetPassword'
import AdminDashboard from './components/admin/AdminDashboard'
import Dashboard from './components/user/Dashboard'
import Profile from './components/user/Profile'
import EditProfile from './components/user/EditProfile'
import ChangePassword from './components/user/ChangePassword'
import GrammarChecker from './components/user/GrammarChecker'
import Paraphraser from './components/user/WritingAssistant'
import LearningPath from './components/user/LearningPath'
import Quizzes from './components/user/Quizzes'
import QuizDetails from './components/user/QuizDetails'
import Quiz from './components/user/Quiz'
import QuizResult from './components/user/QuizResult'
import Progress from './components/user/Progress'
import Achievements from './components/user/Achievements'
import Leaderboard from './components/user/Leaderboard'
import WritingAssistant from './components/user/WritingAssistant'
import TopicDetails from './components/user/TopicDetails'
import Challenges from './components/user/Challenges'
import Feedback from './components/user/Feedback'
import Subscription from './components/user/Subscription'
import PaymentHistory from './components/user/PaymentHistory'
import './App.css'

function AppContent() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Check if user is logged in on component mount
  useEffect(() => {
    const token = localStorage.getItem('token');
    const storedUser = localStorage.getItem('user');
    if (token && storedUser) {
      setIsLoggedIn(true);
      setUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setIsLoggedIn(false);
    setUser(null);
  };

  const handleLoginSuccess = (userData) => {
    setIsLoggedIn(true);
    setUser(userData);
  };

  if (loading) {
    return <div>Loading...</div>;
  }

  // Public routes (password reset)
  const currentPath = window.location.pathname;
  if (currentPath === '/reset-password') {
    return <ResetPassword />;
  }

  // If not logged in, show auth container
  if (!isLoggedIn) {
    return <AuthContainer onLoginSuccess={handleLoginSuccess} />;
  }

  // Routes for all authenticated users
  return (
    <>
      <Toast />
      <Routes>
        {/* Admin Routes - Check for both admin and super_admin */}
        {(user?.role === 'admin' || user?.role === 'super_admin') && (
          <Route path="/admin/*" element={<AdminDashboard user={user} onLogout={handleLogout} />} />
        )}
        
        {/* Regular User Routes */}
        <Route path="/" element={(user?.role === 'admin' || user?.role === 'super_admin') ? <Navigate to="/admin" replace /> : <Dashboard user={user} onLogout={handleLogout} />} />
        <Route path="/dashboard" element={<Dashboard user={user} onLogout={handleLogout} />} />
        <Route path="/profile" element={<Profile user={user} onLogout={handleLogout} />} />
        <Route path="/edit-profile" element={<EditProfile onLogout={handleLogout} />} />
        <Route path="/change-password" element={<ChangePassword onLogout={handleLogout} />} />
        <Route path="/grammar-checker" element={<GrammarChecker onLogout={handleLogout} />} />
        <Route path="/paraphraser" element={<Paraphraser onLogout={handleLogout} />} />
        <Route path="/learning-path" element={<LearningPath onLogout={handleLogout} />} />
        <Route path="/topic/:id" element={<TopicDetails onLogout={handleLogout} />} />
        <Route path="/quizzes" element={<Quizzes onLogout={handleLogout} />} />
        <Route path="/quiz/:id" element={<QuizDetails />} />
        <Route path="/quiz" element={<Quiz onLogout={handleLogout} />} />
        <Route path="/quiz-result" element={<QuizResult onLogout={handleLogout} />} />
        <Route path="/progress" element={<Progress onLogout={handleLogout} />} />
        <Route path="/achievements" element={<Achievements onLogout={handleLogout} />} />
        <Route path="/leaderboard" element={<Leaderboard onLogout={handleLogout} />} />
        <Route path="/challenges" element={<Challenges onLogout={handleLogout} />} />
        <Route path="/daily-task" element={<Navigate to="/challenges" replace />} />
        <Route path="/writing-assistant" element={<WritingAssistant onLogout={handleLogout} />} />
        <Route path="/feedback" element={<Feedback onLogout={handleLogout} />} />
        <Route path="/subscription" element={<Subscription onLogout={handleLogout} />} />
        <Route path="/payment-history" element={<PaymentHistory onLogout={handleLogout} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}

export default App


