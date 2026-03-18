const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const path = require('path');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'super-secret-smart-map-key';

app.use(cors());
app.use(express.json());

// Serve static UI files from the active directory
app.use(express.static(__dirname));

// JWT Verification Middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access denied. You must be logged in.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token.' });
    req.user = user;
    next();
  });
};

// ====================
// AUTHENTICATION APIs
// ====================
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields are required' });

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    db.run('INSERT INTO users (name, email, password) VALUES (?, ?, ?)', [name, email, hashedPassword], function(err) {
      if (err) {
        if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Email already exists' });
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ message: 'User registered successfully!' });
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during registration' });
  }
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  
  db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) return res.status(400).json({ error: 'Account not found' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(400).json({ error: 'Incorrect password' });

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  });
});

// ====================
// REPORTS APIs
// ====================
app.get('/api/reports', (req, res) => {
  db.all('SELECT * FROM reports ORDER BY ts DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/reports', authenticateToken, (req, res) => {
  const { type, severity, notes, lat, lng, ts } = req.body;
  db.run('INSERT INTO reports (type, severity, notes, lat, lng, ts, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [type, severity, notes, lat, lng, ts, req.user.id], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ message: 'Report synced to global server', reportId: this.lastID });
  });
});

app.post('/api/reports/:id/upvote', authenticateToken, (req, res) => {
  db.run('UPDATE reports SET upvotes = upvotes + 1 WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Community Verified!' });
  });
});

// Default App Route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'home.html'));
});

// Start the Express process
app.listen(PORT, () => {
  console.log(`\n==========================================`);
  console.log(`🚀 Smart Map Backend ACTIVE`);
  console.log(`🌐 Application URL: http://localhost:${PORT}`);
  console.log(`==========================================\n`);
});
