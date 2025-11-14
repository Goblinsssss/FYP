import React, { useEffect, useRef } from 'react';
import { Download } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import '../../styles/Analytics.css';

const GrammarTrend = () => {
  const lessonsChartRef = useRef(null);
  const mistakesChartRef = useRef(null);
  const accuracyChartRef = useRef(null);
  const chartsRef = useRef({});

  useEffect(() => {
    import('chart.js/auto').then(({ default: Chart }) => {
      if (chartsRef.current.lessons) chartsRef.current.lessons.destroy();
      if (chartsRef.current.mistakes) chartsRef.current.mistakes.destroy();
      if (chartsRef.current.accuracy) chartsRef.current.accuracy.destroy();

      chartsRef.current.lessons = new Chart(lessonsChartRef.current, {
        type: 'bar',
        data: {
          labels: ['Tenses', 'Articles', 'Prepositions', 'Conditionals', 'Passive Voice'],
          datasets: [{
            label: 'Access Count',
            data: [120, 95, 80, 60, 40],
            backgroundColor: '#3b82f6',
            borderRadius: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false
        }
      });

      chartsRef.current.mistakes = new Chart(mistakesChartRef.current, {
        type: 'pie',
        data: {
          labels: ['Tense Usage', 'Article Errors', 'Subject-Verb Agreement', 'Preposition Misuse'],
          datasets: [{
            data: [35, 25, 20, 20],
            backgroundColor: ['#f87171', '#fb923c', '#facc15', '#34d399']
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false
        }
      });

      chartsRef.current.accuracy = new Chart(accuracyChartRef.current, {
        type: 'line',
        data: {
          labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4'],
          datasets: [{
            label: 'Quiz Accuracy %',
            data: [72, 76, 80, 85],
            fill: true,
            backgroundColor: 'rgba(59,130,246,0.2)',
            borderColor: '#3b82f6',
            tension: 0.4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              max: 100
            }
          }
        }
      });
    });

    return () => {
      if (chartsRef.current.lessons) chartsRef.current.lessons.destroy();
      if (chartsRef.current.mistakes) chartsRef.current.mistakes.destroy();
      if (chartsRef.current.accuracy) chartsRef.current.accuracy.destroy();
    };
  }, []);

  const handleExport = () => {
    const doc = new jsPDF();
    
    // Add title
    doc.setFontSize(18);
    doc.setTextColor(30, 58, 138);
    doc.text('Grammar Trends Dashboard', 14, 20);
    
    // Add date
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 28);
    
    // Most Accessed Lessons Table
    doc.setFontSize(14);
    doc.setTextColor(30, 58, 138);
    doc.text('Most Accessed Lessons', 14, 40);
    
    autoTable(doc, {
      startY: 45,
      head: [['Lesson', 'Access Count']],
      body: [
        ['Tenses', '120'],
        ['Articles', '95'],
        ['Prepositions', '80'],
        ['Conditionals', '60'],
        ['Passive Voice', '40']
      ],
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
    
    // Common Grammar Mistakes Table
    const finalY1 = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(14);
    doc.setTextColor(30, 58, 138);
    doc.text('Common Grammar Mistakes', 14, finalY1);
    
    autoTable(doc, {
      startY: finalY1 + 5,
      head: [['Mistake Type', 'Percentage']],
      body: [
        ['Tense Usage', '35%'],
        ['Article Errors', '25%'],
        ['Subject-Verb Agreement', '20%'],
        ['Preposition Misuse', '20%']
      ],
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
    
    // Quiz Accuracy Over Time Table
    const finalY2 = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(14);
    doc.setTextColor(30, 58, 138);
    doc.text('Quiz Accuracy Over Time', 14, finalY2);
    
    autoTable(doc, {
      startY: finalY2 + 5,
      head: [['Week', 'Accuracy %']],
      body: [
        ['Week 1', '72%'],
        ['Week 2', '76%'],
        ['Week 3', '80%'],
        ['Week 4', '85%']
      ],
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
    doc.save('grammar-trends-report.pdf');
  };

  return (
    <div className="analytics-container">
      <div className="analytics-header">
        <div>
          <h1 className="analytics-title">Grammar Trends Dashboard</h1>
          <p className="analytics-subtitle">Analyze grammar learning patterns and popular topics</p>
        </div>
        <button className="export-btn" onClick={handleExport}>
          <Download size={18} />
          Export as PDF
        </button>
      </div>

      <div className="charts-grid">
        <div className="chart-card">
          <h3 className="chart-title">Most Accessed Lessons</h3>
          <div className="chart-wrapper">
            <canvas ref={lessonsChartRef}></canvas>
          </div>
        </div>

        <div className="chart-card">
          <h3 className="chart-title">Common Grammar Mistakes</h3>
          <div className="chart-wrapper chart-wrapper-pie">
            <canvas ref={mistakesChartRef}></canvas>
          </div>
        </div>

        <div className="chart-card chart-card-full">
          <h3 className="chart-title">Quiz Accuracy Over Time</h3>
          <div className="chart-wrapper">
            <canvas ref={accuracyChartRef}></canvas>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GrammarTrend;




