import React, { useState } from 'react';
import { Download } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import '../../styles/Analytics.css';

const CompletionStats = () => {
  const [filters, setFilters] = useState({
    userGroup: 'all',
    challengeType: 'all',
    startDate: '',
    endDate: ''
  });

  const statsData = [
    { label: 'Grammar Quizzes Completion', percentage: 85, color: '#3b82f6' },
    { label: 'Grammar Lessons Completion', percentage: 72, color: '#f59e0b' },
    { label: 'Challenges Completion', percentage: 61, color: '#ec4899' },
    { label: 'Writing Exercises Completion', percentage: 78, color: '#10b981' },
    { label: 'Daily Tasks Completion', percentage: 93, color: '#8b5cf6' }
  ];

  const handleExport = () => {
    const doc = new jsPDF();
    
    // Add title
    doc.setFontSize(18);
    doc.setTextColor(30, 58, 138);
    doc.text('Completion Statistics Report', 14, 20);
    
    // Add date
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 28);
    
    // Add filters info
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(`User Group: ${filters.userGroup}`, 14, 38);
    doc.text(`Challenge Type: ${filters.challengeType}`, 14, 44);
    if (filters.startDate) doc.text(`Start Date: ${filters.startDate}`, 14, 50);
    if (filters.endDate) doc.text(`End Date: ${filters.endDate}`, 14, 56);
    
    // Create table data
    const tableData = statsData.map(stat => [
      stat.label,
      `${stat.percentage}%`
    ]);
    
    // Add table using autoTable function
    autoTable(doc, {
      startY: filters.startDate || filters.endDate ? 62 : 56,
      head: [['Completion Type', 'Completion Rate']],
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
      }
    });
    
    // Save the PDF
    doc.save('completion-statistics.pdf');
  };

  return (
    <div className="analytics-container">
      <div className="analytics-header">
        <div>
          <h1 className="analytics-title">Completion Statistics</h1>
          <p className="analytics-subtitle">Track exercise and lesson completion rates</p>
        </div>
        <button className="export-btn" onClick={handleExport}>
          <Download size={18} />
          Export as PDF
        </button>
      </div>

      <div className="filters-section">
        <select 
          value={filters.userGroup}
          onChange={(e) => setFilters({...filters, userGroup: e.target.value})}
          className="filter-select"
        >
          <option value="all">All Users</option>
          <option value="beginner">Beginner Level</option>
          <option value="intermediate">Intermediate Level</option>
          <option value="advanced">Advanced Level</option>
        </select>

        <select 
          value={filters.challengeType}
          onChange={(e) => setFilters({...filters, challengeType: e.target.value})}
          className="filter-select"
        >
          <option value="all">All Challenges</option>
          <option value="quiz">Grammar Quizzes</option>
          <option value="lesson">Lessons</option>
          <option value="challenge">Challenges</option>
          <option value="writing">Writing Exercises</option>
        </select>

        <input 
          type="date" 
          value={filters.startDate}
          onChange={(e) => setFilters({...filters, startDate: e.target.value})}
          className="filter-date"
          placeholder="Start Date"
        />
        <input 
          type="date" 
          value={filters.endDate}
          onChange={(e) => setFilters({...filters, endDate: e.target.value})}
          className="filter-date"
          placeholder="End Date"
        />
      </div>

      <div className="stats-list">
        {statsData.map((stat, index) => (
          <div key={index} className="stat-item">
            <div className="stat-label">{stat.label}</div>
            <div className="progress-bar-container">
              <div 
                className="progress-bar" 
                style={{ 
                  width: `${stat.percentage}%`,
                  backgroundColor: stat.color 
                }}
              >
                {stat.percentage}%
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CompletionStats;




