require('dotenv').config();
const fs = require('fs');
const url = (process.env.SUPABASE_URL || '').trim();
console.log('SUPABASE_URL set:', !!url);
console.log('SUPABASE_URL looks right:', /^https:\/\/[^\s\/]+\.supabase\.co\/?$/.test(url));
console.log('SUPABASE_ANON_KEY set:', !!process.env.SUPABASE_ANON_KEY);
console.log('server.js has accounts code:', fs.readFileSync('server.js', 'utf8').includes('AUTH_ENABLED'));
console.log('public/account.js exists:', fs.existsSync('public/account.js'));
console.log('supabase library exists:', fs.existsSync('public/vendor/supabase-js-2.121.0.js'));