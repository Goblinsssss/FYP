import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UserSidebar from './UserSidebar';
import '../../styles/Common.css';

const ChangePassword = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="user-page-content">
        <div className="page-header">
          <h1 className="page-title">Change Password</h1>
        </div>
        <div className="page-container">
          <div className="content-box">
            <p>Change password page - To be implemented</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChangePassword;


