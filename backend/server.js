require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2');
const session = require('express-session');
const bcrypt = require('bcryptjs');

const requiredVariables = [
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD',
    'SESSION_SECRET',
    'DB_PASSWORD'
];
const missingVariables = requiredVariables.filter((name) =>
    typeof process.env[name] !== 'string' ||
    (name !== 'DB_PASSWORD' && !process.env[name].trim())
);

if (missingVariables.length > 0) {
    console.error(
        `Missing required environment variables in backend/.env: ${missingVariables.join(', ')}`
    );
    process.exit(1);
}

const app = express();
const frontendDirectory = path.join(__dirname, '..', 'frontend');
const port = Number(process.env.PORT) || 3000;
const allowedOrigins = new Set([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
    'http://localhost:5501',
    'http://127.0.0.1:5501'
]);

app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
            return callback(null, true);
        }

        return callback(new Error('Origin is not allowed by CORS'));
    },
    credentials: true
}));
app.use(express.json({ limit: '10kb' }));

app.use(session({
    name: 'portfolio.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 30 * 60 * 1000
    }
}));

const db = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'portfolio',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const adminPasswordHash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12);

function checkAdmin(req, res, next) {
    if (req.session && req.session.isAdmin) {
        return next();
    }

    return res.status(401).json({
        message: 'Please login first'
    });
}

app.post('/login', async (req, res) => {
    const { username, password } = req.body || {};

    if (typeof username !== 'string' || typeof password !== 'string') {
        return res.status(400).json({
            success: false,
            message: 'Please enter your username and password'
        });
    }

    try {
        const validPassword = await bcrypt.compare(
            password,
            adminPasswordHash
        );

        if (username !== process.env.ADMIN_USERNAME || !validPassword) {
            return res.status(401).json({
                success: false,
                message: 'Invalid username or password'
            });
        }

        req.session.regenerate((error) => {
            if (error) {
                console.error('Session regeneration failed:', error.message);
                return res.status(500).json({
                    success: false,
                    message: 'Login could not be completed. Please try again.'
                });
            }

            req.session.isAdmin = true;
            req.session.save((saveError) => {
                if (saveError) {
                    console.error('Session save failed:', saveError.message);
                    return res.status(500).json({
                        success: false,
                        message: 'Login could not be completed. Please try again.'
                    });
                }

                return res.json({
                    success: true,
                    message: 'Login successful!'
                });
            });
        });
    } catch (error) {
        console.error('Login error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Login failed due to a server error'
        });
    }
});

app.post('/logout', checkAdmin, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error('Logout error:', error.message);
            return res.status(500).json({
                message: 'Logout failed. Please try again.'
            });
        }

        res.clearCookie('portfolio.sid', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax'
        });

        return res.json({
            message: 'Logged out successfully'
        });
    });
});

app.post('/contact', (req, res) => {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (!name || !email || !message) {
        return res.status(400).json({
            success: false,
            message: 'Please fill in all fields'
        });
    }

    if (
        name.length > 100 ||
        email.length > 254 ||
        message.length > 5000 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please enter valid contact details and a message under 5000 characters'
        });
    }

    db.query(
        'INSERT INTO contacts (name, email, message) VALUES (?, ?, ?)',
        [name, email, message],
        (error) => {
            if (error) {
                console.error('Contact save failed:', error.message);
                return res.status(500).json({
                    success: false,
                    message: 'Failed to save your message. Please try again.'
                });
            }

            return res.json({
                success: true,
                message: 'Message saved successfully!'
            });
        }
    );
});

app.get('/contacts', checkAdmin, (req, res) => {
    db.query(
        'SELECT id, name, email, message FROM contacts ORDER BY id DESC',
        (error, results) => {
            if (error) {
                console.error('Contact retrieval failed:', error.message);
                return res.status(500).json({
                    message: 'Error retrieving messages'
                });
            }

            return res.json(results);
        }
    );
});

app.delete('/contacts/:id', checkAdmin, (req, res) => {
    if (!/^[1-9]\d*$/.test(req.params.id)) {
        return res.status(400).json({
            message: 'Invalid message ID'
        });
    }

    db.query(
        'DELETE FROM contacts WHERE id = ?',
        [Number(req.params.id)],
        (error, result) => {
            if (error) {
                console.error('Contact deletion failed:', error.message);
                return res.status(500).json({
                    message: 'Delete failed'
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    message: 'Message not found'
                });
            }

            return res.json({
                message: 'Message deleted successfully!'
            });
        }
    );
});

app.get('/admin.html', checkAdmin, (req, res) => {
    res.sendFile(path.join(frontendDirectory, 'admin.html'));
});

app.use(express.static(frontendDirectory));

async function startServer() {
    try {
        await db.promise().query('SELECT 1');
        await db.promise().query(`
            CREATE TABLE IF NOT EXISTS contacts (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(254) NOT NULL,
                message TEXT NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        app.listen(port, () => {
            console.log(`MySQL connected; contacts table is ready.`);
            console.log(`Portfolio available at http://localhost:${port}`);
        });
    } catch (error) {
        console.error(
            `Unable to initialize MySQL (${error.code || 'unknown error'}): ${error.message}`
        );
        await db.end();
        process.exitCode = 1;
    }
}

startServer();
