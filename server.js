const express = require('express');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// FreeCAD Binary path - Windows path with spaces needs quoting
const FREECAD_CMD = process.env.FREECAD_BIN ||
    'C:\\Users\\NIKINTOSH\\AppData\\Local\\Programs\\FreeCAD 1.0\\bin\\FreeCADCmd.exe';

const PORT = process.env.PORT || 3000;

// Ensure temp directory exists
const tempDir = path.resolve(__dirname, 'temp');
if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
}

app.post('/api/generate', (req, res) => {
    const params = req.body;
    const timestamp = Date.now();
    const outputPath = path.resolve(tempDir, `house_${timestamp}.stl`);
    const scriptPath = path.resolve(__dirname, 'generators', 'house_generator.py');

    console.log('🔨 Generating house with params:', params);
    console.log('📁 Output path:', outputPath);

    // Arguments for the generator script
    // We add '--' to tell FreeCAD to pass the remaining arguments to the script
    const pyArgs = [
        scriptPath,
        '--',
        '--length', String(params.length || 10000),
        '--width', String(params.width || 8000),
        '--wall_height', String(params.wallHeight || 3000),
        '--roof_angle', String(params.roofAngle || 30),
        '--output', outputPath
    ];

    console.log('🚀 Running FreeCAD:', FREECAD_CMD);
    console.log('📝 Arguments:', pyArgs.join(' '));

    // Spawn FreeCAD process
    const freecad = spawn(FREECAD_CMD, pyArgs, {
        shell: false,
        windowsHide: true
    });

    let stdoutData = '';
    let stderrData = '';

    freecad.stdout.on('data', (data) => {
        stdoutData += data.toString();
        console.log('FreeCAD stdout:', data.toString());
    });

    freecad.stderr.on('data', (data) => {
        stderrData += data.toString();
        console.log('FreeCAD stderr:', data.toString());
    });

    freecad.on('error', (err) => {
        console.error('Failed to start FreeCAD:', err);
        res.status(500).json({
            error: 'Failed to start FreeCAD process',
            details: err.message
        });
    });

    freecad.on('close', (code) => {
        console.log(`FreeCAD exited with code ${code}`);

        // Check if output files were created regardless of exit code
        const basePath = outputPath.replace('.stl', '');
        const files = {
            foundation: `${basePath}_foundation.stl`,
            walls: `${basePath}_walls.stl`,
            roof: `${basePath}_roof.stl`
        };

        if (fs.existsSync(files.walls)) {
            console.log('✅ STL files created successfully');

            const results = {};
            let totalSize = 0;

            try {
                // Read all files
                for (const [key, filepath] of Object.entries(files)) {
                    if (fs.existsSync(filepath)) {
                        const data = fs.readFileSync(filepath);
                        results[key] = data.toString('base64');
                        totalSize += data.length;
                        fs.unlinkSync(filepath); // Clean up
                    }
                }
                console.log('🧹 Temp files cleaned up');
            } catch (e) {
                console.warn('Error reading/cleaning files:', e.message);
            }

            res.json({
                success: true,
                parts: results,
                size: totalSize,
                log: stdoutData
            });
        } else {
            console.error('❌ Output file was not created');
            res.status(500).json({
                error: 'Output file was not created',
                stdout: stdoutData,
                stderr: stderrData
            });
        }
    });
});

app.post('/api/generate-framing', (req, res) => {
    const params = req.body;
    const timestamp = Date.now();
    const outputPath = path.resolve(tempDir, `framing_${timestamp}.stl`);
    const scriptPath = path.resolve(__dirname, 'generators', 'framing_generator.py');

    console.log('🔨 Generating framing with params:', params);

    const pyArgs = [
        scriptPath,
        '--',
        '--length', String(params.length || 6000),
        '--width', String(params.width || 4000),
        '--wall_height', String(params.wallHeight || 2438),
        '--output', outputPath
    ];

    const freecad = spawn(FREECAD_CMD, pyArgs, {
        shell: false,
        windowsHide: true
    });

    let stdoutData = '';
    let stderrData = '';

    freecad.stdout.on('data', (data) => stdoutData += data.toString());
    freecad.stderr.on('data', (data) => stderrData += data.toString());

    freecad.on('close', (code) => {
        console.log(`FreeCAD Framing exited with code ${code}`);

        const basePath = outputPath.replace('.stl', '');
        const framingFile = `${basePath}_framing.stl`;

        if (fs.existsSync(framingFile)) {
            console.log('✅ Framing STL created');
            const data = fs.readFileSync(framingFile);
            fs.unlinkSync(framingFile);

            res.json({
                success: true,
                parts: { framing: data.toString('base64') }, // Return as 'framing' part
                log: stdoutData
            });
        } else {
            res.status(500).json({
                error: 'Framing generation failed',
                details: stderrData || stdoutData
            });
        }
    });
});

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        freecad: FREECAD_CMD,
        timestamp: new Date().toISOString()
    });
});

app.listen(PORT, () => {
    console.log(`🚀 FreeCAD BIM Server running on http://localhost:${PORT}`);
    console.log(`📁 Using FreeCAD at: ${FREECAD_CMD}`);
});
