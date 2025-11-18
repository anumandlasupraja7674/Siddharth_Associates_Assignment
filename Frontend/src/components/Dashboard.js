import React, { useState, useCallback } from 'react';
import axios from 'axios';
import { useDropzone } from 'react-dropzone';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Upload, FileSpreadsheet, TrendingUp, DollarSign, Package, Users } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const COLORS = ['#667eea', '#764ba2', '#f093fb', '#4facfe', '#43e97b', '#fa709a', '#fee140', '#30cfd0'];

const Dashboard = () => {
  const [uploadStatus, setUploadStatus] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [fileInfo, setFileInfo] = useState(null);
  const [activeTab, setActiveTab] = useState('summary');
  const [analysisData, setAnalysisData] = useState({});
  const [error, setError] = useState('');

  const onDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return;

    const file = acceptedFiles[0];
    const formData = new FormData();
    formData.append('file', file);

    setIsLoading(true);
    setError('');
    setUploadStatus('');

    try {
      const response = await axios.post(`${API}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (response.data.success) {
        setFileInfo(response.data);
        setUploadStatus('File uploaded successfully!');
        // Load all analyses
        await loadAllAnalyses();
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Upload failed');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/vnd.ms-excel': ['.xls']
    },
    maxFiles: 1
  });

  const loadAllAnalyses = async () => {
    setIsLoading(true);
    try {
      const [summary, yearWise, hsnWise, categoryWise, modelWise, dutyStructure, supplierTrends] = await Promise.all([
        axios.get(`${API}/analysis/summary`),
        axios.get(`${API}/analysis/year-wise`),
        axios.get(`${API}/analysis/hsn-wise`),
        axios.get(`${API}/analysis/category-wise`),
        axios.get(`${API}/analysis/model-wise`),
        axios.get(`${API}/analysis/duty-structure`),
        axios.get(`${API}/analysis/supplier-trends`)
      ]);

      setAnalysisData({
        summary: summary.data,
        yearWise: yearWise.data,
        hsnWise: hsnWise.data,
        categoryWise: categoryWise.data,
        modelWise: modelWise.data,
        dutyStructure: dutyStructure.data,
        supplierTrends: supplierTrends.data
      });
    } catch (err) {
      setError('Failed to load analysis data');
    } finally {
      setIsLoading(false);
    }
  };

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(value);
  };

  const formatNumber = (value) => {
    return new Intl.NumberFormat('en-IN').format(value);
  };

  const renderSummaryTab = () => {
    if (!analysisData.summary?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const data = analysisData.summary.data;

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card" data-testid="total-value-card">
            <div className="stat-label">Total Value</div>
            <div className="stat-value">{formatCurrency(data.total_value_inr)}</div>
          </div>
          <div className="stat-card" data-testid="total-duty-card">
            <div className="stat-label">Total Duty</div>
            <div className="stat-value">{formatCurrency(data.total_duty_inr)}</div>
          </div>
          <div className="stat-card" data-testid="grand-total-card">
            <div className="stat-label">Grand Total</div>
            <div className="stat-value">{formatCurrency(data.grand_total_inr)}</div>
          </div>
          <div className="stat-card" data-testid="total-transactions-card">
            <div className="stat-label">Transactions</div>
            <div className="stat-value">{formatNumber(data.total_transactions)}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Quantity</div>
            <div className="stat-value">{formatNumber(data.total_quantity)}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Unique HSN Codes</div>
            <div className="stat-value">{data.unique_hsn_codes}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Unique Suppliers</div>
            <div className="stat-value">{data.unique_suppliers}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Avg Transaction</div>
            <div className="stat-value">{formatCurrency(data.avg_transaction_value)}</div>
          </div>
        </div>
      </div>
    );
  };

  const renderYearWiseTab = () => {
    if (!analysisData.yearWise?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const data = analysisData.yearWise.data;

    return (
      <div>
        <div className="chart-container" data-testid="year-wise-chart">
          <h3 style={{ marginBottom: '1.5rem', fontSize: '1.5rem', fontWeight: '600' }}>Year-wise Grand Total Trend</h3>
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="Year" stroke="#6b7280" />
              <YAxis stroke="#6b7280" />
              <Tooltip 
                formatter={(value) => formatCurrency(value)}
                contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Legend />
              <Line type="monotone" dataKey="Grand_Total_INR" stroke="#667eea" strokeWidth={3} name="Grand Total (INR)" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-container">
          <h3 style={{ marginBottom: '1.5rem', fontSize: '1.5rem', fontWeight: '600' }}>YoY Growth Rate</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data.filter(d => d.YoY_Growth_)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="Year" stroke="#6b7280" />
              <YAxis stroke="#6b7280" />
              <Tooltip 
                formatter={(value) => `${value.toFixed(2)}%`}
                contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Bar dataKey="YoY_Growth_%" fill="#764ba2" name="YoY Growth (%)" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="data-table-container">
          <table className="data-table" data-testid="year-wise-table">
            <thead>
              <tr>
                <th>Year</th>
                <th>Total Value (INR)</th>
                <th>Duty Paid (INR)</th>
                <th>Grand Total (INR)</th>
                <th>YoY Growth (%)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => (
                <tr key={idx}>
                  <td>{row.Year}</td>
                  <td>{formatCurrency(row.TOTAL_VALUE_INR)}</td>
                  <td>{formatCurrency(row.DUTY_PAID_INR)}</td>
                  <td>{formatCurrency(row.Grand_Total_INR)}</td>
                  <td>{row.YoY_Growth_% ? `${row.YoY_Growth_%}%` : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderHSNWiseTab = () => {
    if (!analysisData.hsnWise?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const data = analysisData.hsnWise.data;

    return (
      <div>
        <div className="chart-container" data-testid="hsn-wise-chart">
          <h3 style={{ marginBottom: '1.5rem', fontSize: '1.5rem', fontWeight: '600' }}>HSN Code Contribution (%)</h3>
          <ResponsiveContainer width="100%" height={400}>
            <PieChart>
              <Pie
                data={data.slice(0, 8)}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={(entry) => `${entry['HS CODE']}: ${entry['Contribution_%'].toFixed(1)}%`}
                outerRadius={150}
                fill="#8884d8"
                dataKey="Contribution_%"
              >
                {data.slice(0, 8).map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(value) => `${value.toFixed(2)}%`} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="data-table-container">
          <table className="data-table" data-testid="hsn-wise-table">
            <thead>
              <tr>
                <th>HSN Code</th>
                <th>Description</th>
                <th>Total Value (INR)</th>
                <th>Duty (INR)</th>
                <th>Grand Total (INR)</th>
                <th>Contribution (%)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => (
                <tr key={idx}>
                  <td>{row['HS CODE']}</td>
                  <td>{row.HSN_Description}</td>
                  <td>{formatCurrency(row.TOTAL_VALUE_INR)}</td>
                  <td>{formatCurrency(row.DUTY_PAID_INR)}</td>
                  <td>{formatCurrency(row.Grand_Total_INR)}</td>
                  <td>{row['Contribution_%'].toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderCategoryWiseTab = () => {
    if (!analysisData.categoryWise?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const data = analysisData.categoryWise.data;

    return (
      <div>
        <div className="chart-container" data-testid="category-wise-chart">
          <h3 style={{ marginBottom: '1.5rem', fontSize: '1.5rem', fontWeight: '600' }}>Category-wise Distribution</h3>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="Sub_Category" stroke="#6b7280" angle={-45} textAnchor="end" height={100} />
              <YAxis stroke="#6b7280" />
              <Tooltip 
                formatter={(value) => formatCurrency(value)}
                contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Legend />
              <Bar dataKey="Grand_Total_INR" fill="#4facfe" name="Grand Total (INR)" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="data-table-container">
          <table className="data-table" data-testid="category-wise-table">
            <thead>
              <tr>
                <th>Main Category</th>
                <th>Sub Category</th>
                <th>Total Value (INR)</th>
                <th>Duty (INR)</th>
                <th>Quantity</th>
                <th>Grand Total (INR)</th>
                <th>Contribution (%)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => (
                <tr key={idx}>
                  <td>{row.Main_Category}</td>
                  <td>{row.Sub_Category}</td>
                  <td>{formatCurrency(row.TOTAL_VALUE_INR)}</td>
                  <td>{formatCurrency(row.DUTY_PAID_INR)}</td>
                  <td>{formatNumber(row.QUANTITY)}</td>
                  <td>{formatCurrency(row.Grand_Total_INR)}</td>
                  <td>{row['Contribution_%'].toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderModelWiseTab = () => {
    if (!analysisData.modelWise?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const data = analysisData.modelWise.data;

    return (
      <div>
        <div className="data-table-container">
          <table className="data-table" data-testid="model-wise-table">
            <thead>
              <tr>
                <th>Year</th>
                <th>Model Number</th>
                <th>Quantity</th>
                <th>Total Value (INR)</th>
                <th>Avg Unit Price (USD)</th>
                <th>Per Unit Cost with Duty (INR)</th>
                <th>Duty (INR)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => (
                <tr key={idx}>
                  <td>{row.Year}</td>
                  <td>{row.Model_Number}</td>
                  <td>{formatNumber(row.QUANTITY)}</td>
                  <td>{formatCurrency(row.TOTAL_VALUE_INR)}</td>
                  <td>${row.Avg_Unit_Price_USD}</td>
                  <td>{formatCurrency(row.Per_Unit_Cost_With_Duty)}</td>
                  <td>{formatCurrency(row.DUTY_PAID_INR)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderDutyStructureTab = () => {
    if (!analysisData.dutyStructure?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const { summary, distribution } = analysisData.dutyStructure.data;

    const distributionData = Object.entries(distribution).map(([range, count]) => ({
      range,
      count
    }));

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card" data-testid="avg-duty-card">
            <div className="stat-label">Average Duty</div>
            <div className="stat-value">{summary['average_duty_%']}%</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Min Duty</div>
            <div className="stat-value">{summary['min_duty_%']}%</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Max Duty</div>
            <div className="stat-value">{summary['max_duty_%']}%</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Median Duty</div>
            <div className="stat-value">{summary['median_duty_%']}%</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Exceptions</div>
            <div className="stat-value">{summary.total_exceptions}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Exception Rate</div>
            <div className="stat-value">{summary['exception_rate_%']}%</div>
          </div>
        </div>

        <div className="chart-container" data-testid="duty-distribution-chart">
          <h3 style={{ marginBottom: '1.5rem', fontSize: '1.5rem', fontWeight: '600' }}>Duty Range Distribution</h3>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={distributionData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="range" stroke="#6b7280" />
              <YAxis stroke="#6b7280" />
              <Tooltip 
                contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Bar dataKey="count" fill="#43e97b" name="Number of Transactions" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  };

  const renderSupplierTrendsTab = () => {
    if (!analysisData.supplierTrends?.data) return <div className="loading-spinner"><div className="spinner"></div></div>;

    const { latest_year, latest_year_suppliers, all_years } = analysisData.supplierTrends.data;

    return (
      <div>
        <h3 style={{ marginBottom: '1.5rem', fontSize: '1.5rem', fontWeight: '600' }}>Latest Year ({latest_year}) - Top Suppliers</h3>
        <div className="data-table-container" data-testid="supplier-trends-table">
          <table className="data-table">
            <thead>
              <tr>
                <th>Supplier (IEC)</th>
                <th>Total Value (INR)</th>
                <th>Quantity</th>
                <th>Contribution (%)</th>
              </tr>
            </thead>
            <tbody>
              {latest_year_suppliers.map((row, idx) => (
                <tr key={idx}>
                  <td>{row.IEC}</td>
                  <td>{formatCurrency(row.TOTAL_VALUE_INR)}</td>
                  <td>{formatNumber(row.QUANTITY)}</td>
                  <td>{row['Contribution_%'].toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'summary':
        return renderSummaryTab();
      case 'yearWise':
        return renderYearWiseTab();
      case 'hsnWise':
        return renderHSNWiseTab();
      case 'categoryWise':
        return renderCategoryWiseTab();
      case 'modelWise':
        return renderModelWiseTab();
      case 'dutyStructure':
        return renderDutyStructureTab();
      case 'supplierTrends':
        return renderSupplierTrendsTab();
      default:
        return null;
    }
  };

  return (
    <div className="dashboard-container">
      <div className="dashboard-header" data-testid="dashboard-header">
        <h1>Trade Data Analytics Dashboard</h1>
        <p>Comprehensive import/export analysis for household steel products (2017-2025)</p>
      </div>

      <div className="upload-section" data-testid="upload-section">
        <div {...getRootProps()} className="upload-dropzone" data-testid="upload-dropzone">
          <input {...getInputProps()} />
          <Upload className="upload-icon" size={64} />
          {isDragActive ? (
            <p style={{ fontSize: '1.1rem', color: '#667eea', fontWeight: '600' }}>Drop the Excel file here...</p>
          ) : (
            <div>
              <p style={{ fontSize: '1.1rem', marginBottom: '0.5rem', fontWeight: '600' }}>Drag & drop your Excel file here</p>
              <p style={{ color: '#6b7280', fontSize: '0.95rem' }}>or click to browse (supports .xlsx, .xls)</p>
            </div>
          )}
        </div>

        {isLoading && (
          <div className="loading-spinner" data-testid="loading-spinner">
            <div className="spinner"></div>
            <p style={{ marginTop: '1rem' }}>Processing your data...</p>
          </div>
        )}

        {uploadStatus && (
          <div className="alert alert-success" data-testid="upload-success">
            {uploadStatus} - {fileInfo?.total_rows} rows processed ({fileInfo?.year_range})
          </div>
        )}

        {error && (
          <div className="alert alert-error" data-testid="upload-error">
            {error}
          </div>
        )}
      </div>

      {fileInfo && (
        <div className="analysis-tabs" data-testid="analysis-tabs">
          <div className="tab-buttons">
            <button 
              className={`tab-button ${activeTab === 'summary' ? 'active' : ''}`}
              onClick={() => setActiveTab('summary')}
              data-testid="tab-summary"
            >
              Summary
            </button>
            <button 
              className={`tab-button ${activeTab === 'yearWise' ? 'active' : ''}`}
              onClick={() => setActiveTab('yearWise')}
              data-testid="tab-year-wise"
            >
              Year-wise Analysis
            </button>
            <button 
              className={`tab-button ${activeTab === 'hsnWise' ? 'active' : ''}`}
              onClick={() => setActiveTab('hsnWise')}
              data-testid="tab-hsn-wise"
            >
              HSN Code Analysis
            </button>
            <button 
              className={`tab-button ${activeTab === 'categoryWise' ? 'active' : ''}`}
              onClick={() => setActiveTab('categoryWise')}
              data-testid="tab-category-wise"
            >
              Category Analysis
            </button>
            <button 
              className={`tab-button ${activeTab === 'modelWise' ? 'active' : ''}`}
              onClick={() => setActiveTab('modelWise')}
              data-testid="tab-model-wise"
            >
              Model Analysis
            </button>
            <button 
              className={`tab-button ${activeTab === 'dutyStructure' ? 'active' : ''}`}
              onClick={() => setActiveTab('dutyStructure')}
              data-testid="tab-duty-structure"
            >
              Duty Structure
            </button>
            <button 
              className={`tab-button ${activeTab === 'supplierTrends' ? 'active' : ''}`}
              onClick={() => setActiveTab('supplierTrends')}
              data-testid="tab-supplier-trends"
            >
              Supplier Trends
            </button>
          </div>

          <div className="tab-content">
            {renderTabContent()}
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;