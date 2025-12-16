# FreeCAD Headless BIM Web Editor - Complete Setup Guide

> **Purpose**: Build a web-based 3D CAD editor using FreeCAD as a headless geometry engine. This enables generation of complex BIM objects (walls with windows, roofs, structural elements) using industry-standard B-Rep geometry and the Arch workbench.

> [!IMPORTANT]
> **Resource Warning**: FreeCAD is significantly heavier than OpenSCAD.
> - **Minimum RAM**: 1GB (2GB recommended). Do **NOT** try this on Render's 512MB Free Tier.
> - **Docker Image**: ~1.5GB - 2.0GB.
> - **CPU**: Dedicated CPU recommended for reasonable performance (2-5s per generation).

---

## 📋 Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Prerequisites](#prerequisites)
3. [Project Structure](#project-structure)
4. [Installation Steps](#installation-steps)
5. [Python Generation Scripts](#python-generation-scripts)
6. [Server Implementation](#server-implementation)
7. [Docker & Deployment](#docker--deployment)
8. [API Reference](#api-reference)

---

## 🏗️ Architecture Overview

The architecture follows the "Geometry as a Service" pattern:

```
┌─────────────────────────────────────────────────────────────────┐
│                        BROWSER (Frontend)                       │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │
│  │  Parameter  │  │   Three.js  │  │    BIM Display Panel    │ │
│  │   Sliders   │  │   Viewer    │  │  (Costs, Materials)     │ │
│  └──────┬──────┘  └──────▲──────┘  └────────────▲────────────┘ │
│         │                │                      │               │
│         │    JSON Params │    GLTF/STL Binary   │  JSON BIM     │
└─────────┼────────────────┼──────────────────────┼───────────────┘
          │                │                      │
          ▼                │                      │
┌─────────────────────────────────────────────────────────────────┐
│                     NODE.JS SERVER (Express)                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │
│  │  /api/      │  │   Child     │  │   BIM Calculator        │ │
│  │  generate   │──│   Process   │  │   (node-stl parsing)    │ │
│  └─────────────┘  └──────┬──────┘  └─────────────────────────┘ │
└──────────────────────────┼──────────────────────────────────────┘
                           │ Runs `freecadcmd generator.py`
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│                   FREECAD (Headless Engine)                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │
│  │ Python API  │  │ Arch / Part │  │   GLTF Export           │ │
│  │ (Generator) │──│  Modules    │──│   (Standard Format)     │ │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

### Why FreeCAD?

| Feature | OpenSCAD | FreeCAD (Headless) |
|---------|----------|-------------------|
| **Geometry Kernel** | CSG (Mesh approximation) | **OpenCASCADE (True B-Rep)** |
| **BIM Specifics** | Manual geometry | **Native Arch Workbench** |
| **BIM/IFC Support** | None | **Full IFC Export** |
| **Curved Surfaces** | Low poly count | **Perfect mathematical curves** |
| **Complexity** | Low to Medium | **High** |

---

## 📦 Prerequisites

### Local Development (Windows)

1. **FreeCAD**: https://www.freecad.org/downloads.php
   - Install to default location
   - Add `bin` directory to your system PATH (e.g., `C:\Program Files\FreeCAD 0.21\bin`)
2. **Node.js 18+**: https://nodejs.org/
3. **Python 3.10+**: (Usually bundled with FreeCAD)

### Verify Installation

```powershell
freecadcmd --version   # Should show FreeCAD version (e.g., 0.21.x)
```

---

## 📁 Project Structure

```
freecad-bim-editor/
├── package.json
├── server.js                 # Express API server
├── bim-calculator.js         # Material cost calculations
├── materials.json            # Material database
├── Dockerfile                # Production container
├── render.yaml               # Deployment config
├── .dockerignore
│
├── generators/               # Python scripts for FreeCAD
│   ├── house_generator.py    # Main house generation logic
│   ├── lib/                  # Shared python modules
│       └── utils.py
│
├── public/                   # Frontend static files
└── temp/                     # Temporary output files
```

---

## 🚀 Installation Steps

### Step 1: Initialize Project

```powershell
mkdir freecad-bim-editor
cd freecad-bim-editor
npm init -y
npm install express cors node-stl
```

---

## 🐍 Python Generation Scripts

This is the core engine. Instead of `.scad` files, we write Python scripts that use FreeCAD's internal API.

### `generators/house_generator.py`

```python
import sys
import json
import argparse
import math

# Add FreeCAD libs to path if running locally outside FreeCAD environment
# (Not needed in Docker or if using freecadcmd)
try:
    import FreeCAD
    import Part
    import Arch
    import Draft
    import Mesh
except ImportError:
    print("Error: FreeCAD modules not found. Run this with freecadcmd.")
    sys.exit(1)

def generate_house(length, width, wall_height, roof_angle, output_path):
    """
    Generate a house using Arch workbench
    dimensions in mm
    """
    doc = FreeCAD.newDocument("House")
    
    # 1. Foundation (Structure)
    # -------------------------
    # Create a base rectangle for the slab
    p1 = FreeCAD.Vector(0, 0, 0)
    p2 = FreeCAD.Vector(length, 0, 0)
    p3 = FreeCAD.Vector(length, width, 0)
    p4 = FreeCAD.Vector(0, width, 0)
    base_wire = Draft.make_wire([p1, p2, p3, p4], closed=True)
    
    # Create Structure (Slab)
    foundation = Arch.makeStructure(base_wire, height=300)
    foundation.Label = "Foundation"
    foundation.Placement.Base = FreeCAD.Vector(0, 0, -300)
    
    # 2. Walls
    # --------
    # Create wall base line
    wall_wire = Draft.make_wire([p1, p2, p3, p4], closed=True)
    wall = Arch.makeWall(wall_wire, height=wall_height, width=200)
    wall.Label = "Walls"
    wall.Align = "Right" # Align inner or outer
    
    # 3. Roof
    # -------
    # Create roof profile
    # For a simple gable roof, we use the same base wire
    roof = Arch.makeRoof(wall_wire)
    roof.Angles = [roof_angle, roof_angle, roof_angle, roof_angle] # Hip roof by default
    roof.Runs = [0, 0, 0, 0] # Simple eaves
    roof.Heights = [0, 0, 2000] # Auto-calc
    
    # Move roof to top of walls
    roof.Placement.Base = FreeCAD.Vector(0, 0, wall_height)
    
    # 4. Windows/Doors (Boolean Cuts)
    # -------------------------------
    # Create a box for the door
    door_cutout = Part.makeBox(1000, 500, 2100) # w, d, h
    door_cutout.translate(FreeCAD.Vector(4000, -100, 0)) # Position
    
    # Cut the wall
    # In FreeCAD Arch, windows are usually attached, but simple boolean works for MVP
    # For robust BIM, use Arch.makeWindow with a WindowPreset
    
    # Simplified boolean for export speed
    wall_shape = wall.Shape.cut(door_cutout)
    wall.Shape = wall_shape
    
    # 5. Export
    # ---------
    # Combine all shapes into a compound
    final_shape = Part.makeCompound([
        foundation.Shape,
        wall.Shape,
        roof.Shape
    ])
    
    # Export to STL
    # Mesh.export([foundation, wall, roof], output_path) produces separate meshes
    # For single STL:
    mesh = Mesh.Mesh()
    mesh.addFacets(final_shape.tessellate(100)) # 100 = deflection/accuracy
    mesh.write(output_path)
    
    print(f"BIM_SUCCESS:{output_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--length", type=float, default=10000)
    parser.add_argument("--width", type=float, default=8000)
    parser.add_argument("--wall_height", type=float, default=3000)
    parser.add_argument("--roof_angle", type=float, default=30)
    parser.add_argument("--output", type=str, required=True)
    
    args = parser.parse_args()
    
    generate_house(
        args.length, 
        args.width, 
        args.wall_height, 
        args.roof_angle, 
        args.output
    )
```

---

## 🖥️ Server Implementation

### `server.js`

```javascript
const express = require('express');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// FreeCAD Binary command
// In Docker, it's just 'freecadcmd'
// On Windows, might need full path
const FREECAD_CMD = process.env.FREECAD_BIN || 'freecadcmd';

app.post('/api/generate', (req, res) => {
    const params = req.body;
    const timestamp = Date.now();
    const outputPath = path.resolve(__dirname, 'temp', `house_${timestamp}.stl`);
    const scriptPath = path.resolve(__dirname, 'generators', 'house_generator.py');

    // Ensure temp dir
    if (!fs.existsSync('temp')) fs.mkdirSync('temp');

    console.log('🔨 Spawning FreeCAD process...');

    // Arguments for the generator script
    const pyArgs = [
        scriptPath,
        '--length', params.length || 10000,
        '--width', params.width || 8000,
        '--wall_height', params.wallHeight || 3000,
        '--roof_angle', params.roofAngle || 30,
        '--output', outputPath
    ];

    // Spawn child process
    const freecad = spawn(FREECAD_CMD, pyArgs);

    let stdoutData = '';
    let stderrData = '';

    freecad.stdout.on('data', (data) => {
        stdoutData += data.toString();
    });

    freecad.stderr.on('data', (data) => {
        stderrData += data.toString();
    });

    freecad.on('close', (code) => {
        console.log(`FreeCAD exited with code ${code}`);
        
        if (code !== 0) {
            console.error('FreeCAD Error:', stderrData);
            return res.status(500).json({ 
                error: 'Geometry generation failed', 
                details: stderrData 
            });
        }

        if (fs.existsSync(outputPath)) {
            // Read generated file
            const fileData = fs.readFileSync(outputPath);
            
            // Delete temp file
            fs.unlinkSync(outputPath);
            
            res.json({
                stl: fileData.toString('base64'),
                log: stdoutData
            });
        } else {
            res.status(500).json({ error: 'Output file was not created' });
        }
    });
});

app.listen(3000, () => console.log('🚀 Server running on port 3000'));
```

---

## 🐳 Docker & Deployment

This is the most critical part. We need a container that has both Node.js and FreeCAD installed.

### `Dockerfile`

```dockerfile
# We use a Debian-based image because FreeCAD is in the apt repositories
FROM node:18-bullseye

# 1. Install System Dependencies & FreeCAD
# freecad-python3 is the headless version library in some repos, 
# but usually 'freecad' package includes 'freecadcmd'
RUN apt-get update && apt-get install -y \
    freecad \
    python3-pip \
    && rm -rf /var/lib/apt/lists/*

# 2. Setup App Directory
WORKDIR /app

# 3. Install Node.js Dependencies
COPY package*.json ./
RUN npm ci --only=production

# 4. Copy Application Code
COPY . .

# 5. Create Temp Directory
RUN mkdir -p temp

# 6. Environment Variables
ENV NODE_ENV=production
# FreeCAD often complains if it doesn't have a USER set
ENV USER=node

# 7. Expose Port
EXPOSE 3000

# 8. Start
CMD ["node", "server.js"]
```

### `render.yaml`

> [!CAUTION]
> **Do not use Free Tier.** Select 'Starter' or 'Standard' plan.

```yaml
services:
  - type: web
    name: freecad-bim-mvp
    runtime: docker
    plan: starter      # Minimum requirement
    envVars:
      - key: FREECAD_BIN
        value: freecadcmd
```

---

## 📋 API Reference

### POST /api/generate

**Request:**
```json
{
  "length": 12000,
  "width": 8000,
  "wallHeight": 2700,
  "roofAngle": 25
}
```

**Response:**
```json
{
  "stl": "base64_encoded_string_...",
  "log": "BIM_SUCCESS:..."
}
```

---

## 🛠️ Advanced: IFC Export

One of the biggest benefits of FreeCAD is **IFC (Industry Foundation Classes)** support. This allows you to export files that can be opened in Revit or ArchiCAD.

To enable this, modify `house_generator.py` to use `export([obj], "file.ifc")` instead of `Mesh.export`.

In `server.js`, you can add a `format` parameter to return `.ifc` files alongside `.stl` for display.

---

**Created**: 2025-12-12
**Compatibility**: FreeCAD 0.20+
