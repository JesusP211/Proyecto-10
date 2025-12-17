const express = require('express');
const session = require('express-session');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = 3000;

// Configurar middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
    secret: 'secreto_farmacias_similares_2025',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// Configurar base de datos
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'Dbzdr@gon21',  // Cambia esto si tu MySQL tiene contraseña
    database: 'sistema_citas_farmacias'
});

// Conectar a la base de datos
db.connect((err) => {
    if (err) {
        console.error(' Error conectando a MySQL:', err);
        return;
    }
    console.log(' Conectado a MySQL');
    
    // Verificar e insertar datos de prueba
    inicializarBaseDeDatos();
});

// Función para inicializar la base de datos
function inicializarBaseDeDatos() {
    // Crear tabla de ausencias si no existe
    const crearAusenciasSql = `
        CREATE TABLE IF NOT EXISTS ausencias_medicas (
            id INT PRIMARY KEY AUTO_INCREMENT,
            id_medico INT NOT NULL,
            fecha DATE NOT NULL,
            motivo VARCHAR(200) NOT NULL,
            descripcion TEXT,
            fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (id_medico) REFERENCES medicos(id) ON DELETE CASCADE
        )
    `;
    
    db.query(crearAusenciasSql, (err) => {
        if (err) console.error('Error creando tabla ausencias:', err);
    });
    
    // Agregar columnas a citas si no existen
    const alterCitasSql = `
        ALTER TABLE citas 
        ADD COLUMN IF NOT EXISTS cancelado_por ENUM('paciente', 'medico', 'sistema') DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS motivo_cancelacion TEXT
    `;
    
    db.query(alterCitasSql, (err) => {
        if (err) console.error('Error alterando tabla citas:', err);
    });
    
    // Verificar si ya hay usuarios
    db.query('SELECT COUNT(*) as count FROM usuarios', (err, results) => {
        if (err) {
            console.error('Error verificando usuarios:', err);
            return;
        }
        
        if (results[0].count === 0) {
            console.log(' Insertando datos de prueba...');
            
            // Insertar usuarios de prueba (CONTRASEÑA: 123456)
            const usuarios = [
                ['admin', '123456', 'admin', 'Administrador Principal', 'admin@farmacias.com'],
                ['dr.perez', '123456', 'medico', 'Dr. Juan Pérez', 'dr.perez@farmacias.com'],
                ['paciente1', '123456', 'paciente', 'María González', 'maria@email.com']
            ];
            
            let usuariosInsertados = 0;
            
            usuarios.forEach((usuario, index) => {
                const sql = `INSERT INTO usuarios 
                    (nombre_usuario, password_hash, tipo_usuario, nombre_completo, email) 
                    VALUES (?, ?, ?, ?, ?)`;
                
                db.query(sql, usuario, (err, result) => {
                    if (err) {
                        console.error('Error insertando usuario:', err);
                        return;
                    }
                    
                    usuariosInsertados++;
                    
                    // Si es el médico, crear su perfil
                    if (usuario[0] === 'dr.perez') {
                        const medicoSql = `INSERT INTO medicos 
                            (id_usuario, especialidad, cedula_profesional, consultorio) 
                            VALUES (?, ?, ?, ?)`;
                        
                        db.query(medicoSql, [result.insertId, 'Medicina General', 'CED123456', 'Consultorio 1'], (err) => {
                            if (err) console.error('Error insertando médico:', err);
                        });
                    }
                    
                    // Cuando todos los usuarios estén insertados
                    if (usuariosInsertados === usuarios.length) {
                        console.log(' Datos de prueba insertados correctamente');
                        console.log(' Usuarios de prueba:');
                        console.log('   Admin: usuario=admin, contraseña=123456');
                        console.log('   Médico: usuario=dr.perez, contraseña=123456');
                        console.log('   Paciente: usuario=paciente1, contraseña=123456');
                    }
                });
            });
        } else {
            console.log(' Base de datos ya tiene datos');
        }
    });
}

// Middleware de autenticación
function requireLogin(req, res, next) {
    if (!req.session.usuario) {
        return res.redirect('/login.html');
    }
    next();
}

function requireRole(role) {
    return (req, res, next) => {
        if (!req.session.usuario || req.session.usuario.tipo !== role) {
            return res.redirect('/login.html');
        }
        next();
    };
}

// ========== RUTAS PÚBLICAS ==========
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/registro', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'registro.html'));
});

// ========== RUTAS DE AUTENTICACIÓN ==========
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    
    console.log(` Intento de login: ${username}`);
    
    const sql = 'SELECT * FROM usuarios WHERE nombre_usuario = ?';
    db.query(sql, [username], (err, results) => {
        if (err) {
            console.error('Error en login:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        
        if (results.length === 0) {
            console.log(` Usuario no encontrado: ${username}`);
            return res.status(401).json({ error: 'Usuario no encontrado' });
        }
        
        const usuario = results[0];
        
        // COMPARAR CONTRASEÑAS DIRECTAMENTE
        if (password !== usuario.password_hash) {
            console.log(` Contraseña incorrecta para: ${username}`);
            return res.status(401).json({ error: 'Contraseña incorrecta' });
        }
        
        console.log(` Login exitoso: ${username} (${usuario.tipo_usuario})`);
        
        // Guardar en sesión
        req.session.usuario = {
            id: usuario.id,
            nombre: usuario.nombre_usuario,
            tipo: usuario.tipo_usuario,
            nombre_completo: usuario.nombre_completo
        };
        
        res.json({
            success: true,
            tipo: usuario.tipo_usuario,
            redirect: `/${usuario.tipo_usuario}.html`
        });
    });
});

app.post('/api/registro', (req, res) => {
    const { nombre_completo, email, telefono, username, password } = req.body;
    
    console.log(` Intento de registro: ${username}`);
    
    // Verificar si el usuario ya existe
    const checkSql = 'SELECT id FROM usuarios WHERE nombre_usuario = ?';
    db.query(checkSql, [username], (err, results) => {
        if (err) {
            console.error('Error verificando usuario:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        
        if (results.length > 0) {
            console.log(` Usuario ya existe: ${username}`);
            return res.status(400).json({ error: 'El usuario ya existe' });
        }
        
        // Insertar nuevo usuario
        const insertSql = `INSERT INTO usuarios 
            (nombre_usuario, password_hash, tipo_usuario, nombre_completo, email, telefono) 
            VALUES (?, ?, 'paciente', ?, ?, ?)`;
        
        db.query(insertSql, [username, password, nombre_completo, email, telefono], (err, result) => {
            if (err) {
                console.error('Error registrando usuario:', err);
                return res.status(500).json({ error: 'Error al registrar' });
            }
            
            console.log(` Usuario registrado: ${username} (ID: ${result.insertId})`);
            
            // Iniciar sesión automáticamente después del registro
            req.session.usuario = {
                id: result.insertId,
                nombre: username,
                tipo: 'paciente',
                nombre_completo: nombre_completo
            };
            
            res.json({ 
                success: true, 
                message: 'Usuario registrado exitosamente',
                tipo: 'paciente',
                redirect: '/paciente.html'
            });
        });
    });
});

app.get('/api/logout', (req, res) => {
    console.log(` Logout: ${req.session.usuario?.nombre}`);
    req.session.destroy();
    res.redirect('/login.html');
});

// ========== RUTAS PARA PACIENTES ==========
app.get('/paciente.html', requireRole('paciente'), (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'paciente.html'));
});

// Obtener médicos disponibles
app.get('/api/medicos', requireLogin, (req, res) => {
    const sql = `
        SELECT m.id, m.especialidad, m.consultorio, u.nombre_completo 
        FROM medicos m 
        JOIN usuarios u ON m.id_usuario = u.id 
        WHERE u.activo = 1
    `;
    
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error obteniendo médicos:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        res.json(results);
    });
});

// Agendar cita
app.post('/api/citas', requireRole('paciente'), (req, res) => {
    const { id_medico, fecha, hora, motivo } = req.body;
    const id_paciente = req.session.usuario.id;
    
    console.log(` Agendando cita: Paciente ${id_paciente}, Médico ${id_medico}, ${fecha} ${hora}`);
    
    // Verificar si el médico tiene ausencia para esa fecha
    const verificarAusenciaSql = `
        SELECT motivo FROM ausencias_medicas 
        WHERE id_medico = ? AND fecha = ?
    `;
    
    db.query(verificarAusenciaSql, [id_medico, fecha], (err, ausenciaResults) => {
        if (err) {
            console.error('Error verificando ausencia:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        
        if (ausenciaResults.length > 0) {
            console.log(` Médico con ausencia: ${ausenciaResults[0].motivo}`);
            return res.status(400).json({ 
                error: `El médico no estará disponible el ${fecha}. Motivo: ${ausenciaResults[0].motivo}` 
            });
        }
        
        // Verificar si ya existe una cita en ese horario
        const verificarCitaSql = `
            SELECT id FROM citas 
            WHERE id_medico = ? AND fecha = ? AND hora = ? AND estado != 'cancelada'
        `;
        
        db.query(verificarCitaSql, [id_medico, fecha, hora], (err, citaResults) => {
            if (err) {
                console.error('Error verificando cita:', err);
                return res.status(500).json({ error: 'Error del servidor' });
            }
            
            if (citaResults.length > 0) {
                return res.status(400).json({ error: 'El horario no está disponible' });
            }
            
            // Crear cita
            const insertSql = `
                INSERT INTO citas (id_paciente, id_medico, fecha, hora, motivo_consulta)
                VALUES (?, ?, ?, ?, ?)
            `;
            
            db.query(insertSql, [id_paciente, id_medico, fecha, hora, motivo], (err, result) => {
                if (err) {
                    console.error('Error creando cita:', err);
                    return res.status(500).json({ error: 'Error al agendar cita' });
                }
                
                console.log(` Cita agendada ID: ${result.insertId}`);
                res.json({ success: true, id: result.insertId });
            });
        });
    });
});

// Obtener citas del paciente
app.get('/api/mis-citas', requireRole('paciente'), (req, res) => {
    const sql = `
        SELECT c.id, c.fecha, c.hora, c.motivo_consulta, c.estado,
               m.especialidad, u.nombre_completo as medico_nombre
        FROM citas c
        JOIN medicos m ON c.id_medico = m.id
        JOIN usuarios u ON m.id_usuario = u.id
        WHERE c.id_paciente = ?
        ORDER BY c.fecha DESC, c.hora DESC
    `;
    
    db.query(sql, [req.session.usuario.id], (err, results) => {
        if (err) {
            console.error('Error obteniendo citas:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        res.json(results);
    });
});

// Cancelar cita (paciente)
app.post('/api/citas/:id/cancelar', requireRole('paciente'), (req, res) => {
    const { id } = req.params;
    const { motivo } = req.body || {};
    
    console.log(` Paciente cancelando cita ID: ${id}`);
    
    const sql = `
        UPDATE citas 
        SET estado = 'cancelada', 
            cancelado_por = 'paciente',
            motivo_cancelacion = ?
        WHERE id = ? AND id_paciente = ?
    `;
    
    db.query(sql, [motivo || 'Cancelada por paciente', id, req.session.usuario.id], (err, result) => {
        if (err) {
            console.error('Error cancelando cita:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Cita no encontrada' });
        }
        
        console.log(` Cita ${id} cancelada por paciente`);
        res.json({ success: true, message: 'Cita cancelada exitosamente' });
    });
});

// ========== RUTAS PARA MÉDICOS ==========
app.get('/medico.html', requireRole('medico'), (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'medico.html'));
});

// Obtener citas del médico
app.get('/api/medico/citas', requireRole('medico'), (req, res) => {
    // Primero obtener el id del médico
    const getMedicoSql = 'SELECT id FROM medicos WHERE id_usuario = ?';
    
    db.query(getMedicoSql, [req.session.usuario.id], (err, medicoResults) => {
        if (err || medicoResults.length === 0) {
            console.error('Error obteniendo médico:', err);
            return res.status(500).json({ error: 'Perfil médico no encontrado' });
        }
        
        const id_medico = medicoResults[0].id;
        const sql = `
            SELECT c.id, c.fecha, c.hora, c.motivo_consulta, c.estado, c.cancelado_por,
                   u.nombre_completo as paciente_nombre, u.telefono
            FROM citas c
            JOIN usuarios u ON c.id_paciente = u.id
            WHERE c.id_medico = ? AND c.fecha >= CURDATE()
            ORDER BY c.fecha, c.hora
        `;
        
        db.query(sql, [id_medico], (err, results) => {
            if (err) {
                console.error('Error obteniendo citas del médico:', err);
                return res.status(500).json({ error: 'Error del servidor' });
            }
            res.json(results);
        });
    });
});

// Actualizar estado de cita (médico)
app.post('/api/citas/:id/estado', requireRole('medico'), (req, res) => {
    const { id } = req.params;
    const { estado } = req.body;
    
    console.log(` Médico actualizando cita ${id} a estado: ${estado}`);
    
    // Primero verificar que el médico es dueño de esta cita
    const getMedicoSql = 'SELECT id FROM medicos WHERE id_usuario = ?';
    
    db.query(getMedicoSql, [req.session.usuario.id], (err, medicoResults) => {
        if (err || medicoResults.length === 0) {
            return res.status(500).json({ error: 'Perfil médico no encontrado' });
        }
        
        const medicoId = medicoResults[0].id;
        
        // Verificar que la cita pertenece a este médico
        const verificarCitaSql = 'SELECT id FROM citas WHERE id = ? AND id_medico = ?';
        
        db.query(verificarCitaSql, [id, medicoId], (err, citaResults) => {
            if (err || citaResults.length === 0) {
                return res.status(404).json({ error: 'Cita no encontrada o no autorizada' });
            }
            
            // Actualizar estado
            const updateSql = 'UPDATE citas SET estado = ? WHERE id = ?';
            
            db.query(updateSql, [estado, id], (err, result) => {
                if (err) {
                    console.error('Error actualizando cita:', err);
                    return res.status(500).json({ error: 'Error del servidor' });
                }
                
                res.json({ success: true });
            });
        });
    });
});

// Cancelar cita (médico)
app.post('/api/medico/citas/:id/cancelar', requireRole('medico'), (req, res) => {
    const { id } = req.params;
    const { motivo } = req.body || {};
    
    console.log(` Médico cancelando cita ID: ${id}`);
    
    // Primero verificar que el médico es dueño de esta cita
    const getMedicoSql = 'SELECT id FROM medicos WHERE id_usuario = ?';
    
    db.query(getMedicoSql, [req.session.usuario.id], (err, medicoResults) => {
        if (err || medicoResults.length === 0) {
            return res.status(500).json({ error: 'Perfil médico no encontrado' });
        }
        
        const medicoId = medicoResults[0].id;
        
        // Verificar que la cita pertenece a este médico
        const verificarCitaSql = 'SELECT id FROM citas WHERE id = ? AND id_medico = ?';
        
        db.query(verificarCitaSql, [id, medicoId], (err, citaResults) => {
            if (err || citaResults.length === 0) {
                return res.status(404).json({ error: 'Cita no encontrada o no autorizada' });
            }
            
            // Cancelar la cita
            const cancelSql = `
                UPDATE citas 
                SET estado = 'cancelada', 
                    cancelado_por = 'medico',
                    motivo_cancelacion = ?
                WHERE id = ?
            `;
            
            db.query(cancelSql, [motivo || 'Cancelada por médico', id], (err, result) => {
                if (err) {
                    console.error('Error cancelando cita:', err);
                    return res.status(500).json({ error: 'Error al cancelar cita' });
                }
                
                console.log(` Cita ${id} cancelada por médico`);
                res.json({ success: true, message: 'Cita cancelada exitosamente' });
            });
        });
    });
});

// ========== APIS PARA AUSENCIAS MÉDICAS ==========

// Registrar ausencia médica
app.post('/api/ausencias', requireRole('medico'), (req, res) => {
    const { fecha, motivo, descripcion } = req.body;
    
    console.log(` Registrando ausencia: Fecha ${fecha}, Motivo: ${motivo}`);
    
    // Primero obtener el ID real del médico
    const getMedicoSql = 'SELECT id FROM medicos WHERE id_usuario = ?';
    
    db.query(getMedicoSql, [req.session.usuario.id], (err, medicoResults) => {
        if (err || medicoResults.length === 0) {
            console.error('Error obteniendo médico:', err);
            return res.status(500).json({ error: 'Perfil médico no encontrado' });
        }
        
        const medicoId = medicoResults[0].id;
        
        // 1. Insertar la ausencia
        const insertAusenciaSql = `
            INSERT INTO ausencias_medicas (id_medico, fecha, motivo, descripcion)
            VALUES (?, ?, ?, ?)
        `;
        
        db.query(insertAusenciaSql, [medicoId, fecha, motivo, descripcion], (err, result) => {
            if (err) {
                console.error('Error registrando ausencia:', err);
                return res.status(500).json({ error: 'Error al registrar ausencia' });
            }
            
            // 2. Cancelar automáticamente todas las citas para esa fecha
            const cancelarCitasSql = `
                UPDATE citas 
                SET estado = 'cancelada', 
                    cancelado_por = 'sistema',
                    motivo_cancelacion = CONCAT('Cancelada por ausencia médica: ', ?)
                WHERE id_medico = ? AND fecha = ? AND estado IN ('pendiente', 'confirmada')
            `;
            
            db.query(cancelarCitasSql, [motivo, medicoId, fecha], (err, cancelResult) => {
                if (err) {
                    console.error('Error cancelando citas:', err);
                    return res.status(500).json({ 
                        error: 'Ausencia registrada pero error cancelando citas' 
                    });
                }
                
                console.log(` Ausencia registrada. ${cancelResult.affectedRows || 0} citas canceladas`);
                res.json({ 
                    success: true, 
                    message: `Ausencia registrada. ${cancelResult.affectedRows || 0} citas canceladas automáticamente` 
                });
            });
        });
    });
});

// Obtener ausencias del médico
app.get('/api/ausencias', requireRole('medico'), (req, res) => {
    const getMedicoSql = 'SELECT id FROM medicos WHERE id_usuario = ?';
    
    db.query(getMedicoSql, [req.session.usuario.id], (err, medicoResults) => {
        if (err || medicoResults.length === 0) {
            return res.status(500).json({ error: 'Perfil médico no encontrado' });
        }
        
        const medicoId = medicoResults[0].id;
        const sql = `
            SELECT id, fecha, motivo, descripcion, 
                   DATE_FORMAT(fecha_registro, '%d/%m/%Y %H:%i') as fecha_registro_formato
            FROM ausencias_medicas 
            WHERE id_medico = ? AND fecha >= CURDATE()
            ORDER BY fecha ASC
        `;
        
        db.query(sql, [medicoId], (err, results) => {
            if (err) {
                console.error('Error obteniendo ausencias:', err);
                return res.status(500).json({ error: 'Error del servidor' });
            }
            res.json(results);
        });
    });
});

// Verificar si hay ausencias para una fecha específica
app.get('/api/ausencias/verificar/:medicoId/:fecha', requireLogin, (req, res) => {
    const { medicoId, fecha } = req.params;
    
    const sql = `
        SELECT motivo, descripcion 
        FROM ausencias_medicas 
        WHERE id_medico = ? AND fecha = ?
    `;
    
    db.query(sql, [medicoId, fecha], (err, results) => {
        if (err) {
            console.error('Error verificando ausencia:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        
        res.json({ 
            tieneAusencia: results.length > 0,
            ausencia: results.length > 0 ? results[0] : null
        });
    });
});

// ========== APIS PARA ESTADÍSTICAS ==========

// Obtener estadísticas de citas
app.get('/api/estadisticas/citas', requireLogin, (req, res) => {
    const usuarioId = req.session.usuario.id;
    const tipoUsuario = req.session.usuario.tipo;
    
    if (tipoUsuario === 'paciente') {
        // Estadísticas para paciente
        const sql = `
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END) as pendientes,
                SUM(CASE WHEN estado = 'confirmada' THEN 1 ELSE 0 END) as confirmadas,
                SUM(CASE WHEN estado = 'cancelada' THEN 1 ELSE 0 END) as canceladas,
                SUM(CASE WHEN fecha = CURDATE() AND estado IN ('pendiente', 'confirmada') THEN 1 ELSE 0 END) as hoy
            FROM citas 
            WHERE id_paciente = ?
        `;
        
        db.query(sql, [usuarioId], (err, results) => {
            if (err) {
                console.error('Error obteniendo estadísticas paciente:', err);
                return res.status(500).json({ error: 'Error del servidor' });
            }
            
            res.json(results[0] || {
                total: 0,
                pendientes: 0,
                confirmadas: 0,
                canceladas: 0,
                hoy: 0
            });
        });
        
    } else if (tipoUsuario === 'medico') {
        // Estadísticas para médico
        const getMedicoSql = 'SELECT id FROM medicos WHERE id_usuario = ?';
        
        db.query(getMedicoSql, [usuarioId], (err, medicoResults) => {
            if (err || medicoResults.length === 0) {
                return res.json({
                    total: 0,
                    pendientes: 0,
                    confirmadas: 0,
                    canceladas: 0,
                    hoy: 0,
                    pacientes: 0
                });
            }
            
            const medicoId = medicoResults[0].id;
            
            const sql = `
                SELECT 
                    COUNT(*) as total,
                    SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END) as pendientes,
                    SUM(CASE WHEN estado = 'confirmada' THEN 1 ELSE 0 END) as confirmadas,
                    SUM(CASE WHEN estado = 'cancelada' THEN 1 ELSE 0 END) as canceladas,
                    SUM(CASE WHEN fecha = CURDATE() AND estado IN ('pendiente', 'confirmada') THEN 1 ELSE 0 END) as hoy,
                    COUNT(DISTINCT id_paciente) as pacientes
                FROM citas 
                WHERE id_medico = ?
            `;
            
            db.query(sql, [medicoId], (err, results) => {
                if (err) {
                    console.error('Error obteniendo estadísticas médico:', err);
                    return res.status(500).json({ error: 'Error del servidor' });
                }
                
                res.json(results[0] || {
                    total: 0,
                    pendientes: 0,
                    confirmadas: 0,
                    canceladas: 0,
                    hoy: 0,
                    pacientes: 0
                });
            });
        });
    } else {
        // Admin - estadísticas generales
        const sql = `
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END) as pendientes,
                SUM(CASE WHEN estado = 'confirmada' THEN 1 ELSE 0 END) as confirmadas,
                SUM(CASE WHEN estado = 'cancelada' THEN 1 ELSE 0 END) as canceladas,
                SUM(CASE WHEN fecha = CURDATE() THEN 1 ELSE 0 END) as hoy
            FROM citas
        `;
        
        db.query(sql, (err, results) => {
            if (err) {
                console.error('Error obteniendo estadísticas admin:', err);
                return res.status(500).json({ error: 'Error del servidor' });
            }
            
            res.json(results[0] || {
                total: 0,
                pendientes: 0,
                confirmadas: 0,
                canceladas: 0,
                hoy: 0
            });
        });
    }
});

// ========== RUTAS PARA ADMINISTRADOR ==========
app.get('/admin.html', requireRole('admin'), (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Obtener todos los usuarios
app.get('/api/usuarios', requireRole('admin'), (req, res) => {
    const sql = 'SELECT id, nombre_usuario, nombre_completo, tipo_usuario, email, fecha_registro FROM usuarios';
    
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error obteniendo usuarios:', err);
            return res.status(500).json({ error: 'Error del servidor' });
        }
        res.json(results);
    });
});

// Crear nuevo médico
app.post('/api/medicos', requireRole('admin'), (req, res) => {
    const { nombre_usuario, password, nombre_completo, especialidad, cedula, consultorio } = req.body;
    
    console.log(`🆕 Creando nuevo médico: ${nombre_completo} (${nombre_usuario})`);
    
    // Crear el usuario
    const createUserSql = `
        INSERT INTO usuarios (nombre_usuario, password_hash, tipo_usuario, nombre_completo)
        VALUES (?, ?, 'medico', ?)
    `;
    
    db.query(createUserSql, [nombre_usuario, password, nombre_completo], (err, userResult) => {
        if (err) {
            console.error('Error creando usuario médico:', err);
            return res.status(500).json({ error: 'Error creando usuario' });
        }
        
        const id_usuario = userResult.insertId;
        
        // Crear el médico
        const createMedicoSql = `
            INSERT INTO medicos (id_usuario, especialidad, cedula_profesional, consultorio)
            VALUES (?, ?, ?, ?)
        `;
        
        db.query(createMedicoSql, [id_usuario, especialidad, cedula, consultorio], (err, medicoResult) => {
            if (err) {
                console.error('Error creando médico:', err);
                return res.status(500).json({ error: 'Error creando médico' });
            }
            
            console.log(` Médico creado ID: ${medicoResult.insertId}`);
            res.json({ success: true, id: medicoResult.insertId });
        });
    });
});

// ========== INICIAR SERVIDOR ==========
app.listen(PORT, () => {
    console.log(` Servidor corriendo en http://localhost:${PORT}`);
    console.log(` Sistema de Citas Médicas - Farmacias Similares`);
    console.log(` Los usuarios de prueba se crearán automáticamente`);
});