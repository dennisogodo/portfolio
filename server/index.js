'use strict';
const { db } = require('./db');
const app = require('./app');

// First run: fill the marketplace with demo printers and gigs.
if (!db.prepare('SELECT 1 FROM users LIMIT 1').get() && process.env.SEED !== '0') {
  require('./seed').seed();
}

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`PrintBazaar running on http://localhost:${PORT}`);
});
