import { useState } from 'react';
import Login from './Login';
import Register from './Register';
import ForgotPassword from './ForgotPassword';

const AuthContainer = ({ onLoginSuccess }) => {
  const [currentView, setCurrentView] = useState('login'); // 'login', 'register', 'forgot-password'

  const handleLoginSuccess = (userData) => {
    if (onLoginSuccess) {
      onLoginSuccess(userData);
    }
  };

  const handleRegisterSuccess = (userData) => {
    if (onLoginSuccess) {
      onLoginSuccess(userData);
    }
  };

  const renderView = () => {
    switch (currentView) {
      case 'register':
        return (
          <Register 
            onRegisterSuccess={handleRegisterSuccess}
            onBackToLogin={() => setCurrentView('login')}
          />
        );
      case 'forgot-password':
        return (
          <ForgotPassword 
            onBackToLogin={() => setCurrentView('login')}
          />
        );
      case 'login':
      default:
        return (
          <Login 
            onLoginSuccess={handleLoginSuccess}
            onNavigateToRegister={() => setCurrentView('register')}
            onNavigateToForgotPassword={() => setCurrentView('forgot-password')}
          />
        );
    }
  };

  return renderView();
};

export default AuthContainer;


