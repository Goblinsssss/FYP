import React, { useState } from 'react';
import { Search, FileDown } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import '../../styles/ActivityDashboard.css';

const ActivityDashboard = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [users] = useState([
    {
      id: 1,
      name: 'Alice Tan',
      email: 'alice@example.com',
      status: 'Active',
      lastActive: '2025-07-24'
    },
    {
      id: 2,
      name: 'John Lim',
      email: 'john@example.com',
      status: 'Inactive',
      lastActive: '2025-06-20'
    },
    {
      id: 3,
      name: 'Rachel Wong',
      email: 'rachel@example.com',
      status: 'Active',
      lastActive: '2025-07-25'
    }
  ]);

  const stats = {
    totalUsers: 328,
    activeUsers: 294,
    inactiveUsers: 34,
    newSignups: 42
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    
    // Add title
    doc.setFontSize(18);
    doc.setTextColor(30, 58, 138);
    doc.text('User Activity Report', 14, 20);
    
    // Add date
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 28);
    
    // Add stats summary
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(`Total Users: ${stats.totalUsers}`, 14, 38);
    doc.text(`Active Users (30 days): ${stats.activeUsers}`, 14, 44);
    doc.text(`Inactive Users: ${stats.inactiveUsers}`, 14, 50);
    doc.text(`New Signups (Month): ${stats.newSignups}`, 14, 56);
    
    // Create table data
    const tableData = filteredUsers.map(user => [
      user.name,
      user.email,
      user.status,
      user.lastActive
    ]);
    
    // Add table using autoTable function
    autoTable(doc, {
      startY: 65,
      head: [['User', 'Email', 'Status', 'Last Active']],
      body: tableData,
      headStyles: {
        fillColor: [30, 60, 114],
        textColor: 255,
        fontStyle: 'bold'
      },
      bodyStyles: {
        textColor: 50
      },
      alternateRowStyles: {
        fillColor: [245, 247, 250]
      },
      columnStyles: {
        2: {
          cellWidth: 25,
          fontStyle: 'bold'
        }
      }
    });
    
    // Save the PDF
    doc.save('user-activity-report.pdf');
  };

  const filteredUsers = users.filter(user =>
    user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="activity-dashboard">
      <div className="page-header">
        <h1>User Activity Report</h1>
        <p>Review user engagement, status, and recent activity.</p>
      </div>

      <div className="stats-cards">
        <StatCard title="Total Users" value={stats.totalUsers} />
        <StatCard title="Active Users (30 days)" value={stats.activeUsers} />
        <StatCard title="Inactive Users" value={stats.inactiveUsers} />
        <StatCard title="New Signups (Month)" value={stats.newSignups} />
      </div>

      <div className="table-container">
        <div className="action-bar">
          <div className="search-box">
            <Search className="search-icon" size={18} />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button className="export-btn" onClick={handleExportPDF}>
            <FileDown size={18} />
            Export as PDF
          </button>
        </div>

        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Status</th>
              <th>Last Active</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map(user => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>{user.email}</td>
                <td>
                  <span className={`status ${user.status.toLowerCase()}`}>
                    {user.status}
                  </span>
                </td>
                <td>{user.lastActive}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {filteredUsers.length === 0 && (
          <div className="no-results">No users found matching your search.</div>
        )}
      </div>
    </div>
  );
};

const StatCard = ({ title, value }) => {
  return (
    <div className="stat-card">
      <h3>{title}</h3>
      <p>{value}</p>
    </div>
  );
};

export default ActivityDashboard;




