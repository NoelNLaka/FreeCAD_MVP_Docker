import sys
import FreeCAD
import Part
import Mesh
import math

# US Standard Dimensions (converted to mm)
STUD_WIDTH = 38.0   # 1.5 inches
STUD_DEPTH = 89.0   # 3.5 inches
SPACING = 406.4     # 16 inches

import os

# Logging setup
log_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'temp', 'frame_debug.log')
def log(msg):
    with open(log_file, 'a') as f:
        f.write(str(msg) + "\n")

def main():
    log("Starting Framing Generator")
    args = sys.argv
    log(f"Args: {args}")
    
    def get_arg(flag, default):
        try:
            if flag in args:
                return float(args[args.index(flag)+1])
        except:
            pass
        return default
    
    length = get_arg("--length", 6000) 
    width = get_arg("--width", 4000)   
    height = get_arg("--wall_height", 2438)
    
    output_path = "temp/framing.stl" 
    try:
        if "--output" in args:
            output_path = args[args.index("--output")+1]
    except:
        pass

    log(f"Params: {length}x{width}x{height} -> {output_path}")
    
    try:
        generate_frame(length, width, height, output_path)
    except Exception as e:
        log(f"Error: {e}")
        import traceback
        log(traceback.format_exc())
        print(f"Error: {e}")
        sys.exit(1)

def create_stud(h, x, y, rotation=0):
    # Create vertical stud
    stud = Part.makeBox(STUD_WIDTH, STUD_DEPTH, h)
    
    # Rotate if needed (for side walls)
    if rotation != 0:
        stud.rotate(FreeCAD.Vector(0,0,0), FreeCAD.Vector(0,0,1), rotation)
        
    stud.translate(FreeCAD.Vector(x, y, STUD_WIDTH)) # Sit on bottom plate
    return stud

def generate_wall(len_mm, h_mm, x_start, y_start, rotation, is_top_bottom=True):
    # Determines if this is a "Long" wall (Top/Bottom) or "Short" wall (Left/Right)
    # is_top_bottom walls run along X axis. 
    # Side walls run along Y axis.
    
    parts = []
    
    # bottom plate
    if is_top_bottom:
        plate = Part.makeBox(len_mm, STUD_DEPTH, STUD_WIDTH)
        plate.translate(FreeCAD.Vector(x_start, y_start, 0))
        parts.append(plate)
        
        # Top plate (double)
        top1 = Part.makeBox(len_mm, STUD_DEPTH, STUD_WIDTH)
        top1.translate(FreeCAD.Vector(x_start, y_start, h_mm - STUD_WIDTH)) # Single top plate for simple MPV
        parts.append(top1)
    else:
        # For rotated walls, dimensions swap
        plate = Part.makeBox(STUD_DEPTH, len_mm, STUD_WIDTH)
        plate.translate(FreeCAD.Vector(x_start, y_start, 0))
        parts.append(plate)
        
        # Top plate
        top1 = Part.makeBox(STUD_DEPTH, len_mm, STUD_WIDTH)
        top1.translate(FreeCAD.Vector(x_start, y_start, h_mm - STUD_WIDTH))
        parts.append(top1)

    # Studs
    num_studs = int(len_mm / SPACING) + 1
    stud_h = h_mm - (2 * STUD_WIDTH) # Between plates
    
    for i in range(num_studs):
        offset = i * SPACING
        if is_top_bottom:
            s_x = x_start + offset
            if s_x + STUD_WIDTH > x_start + len_mm: break
            parts.append(create_stud(stud_h, s_x, y_start, 0))
        else:
            s_y = y_start + offset
            if s_y + STUD_WIDTH > y_start + len_mm: break
            # Rotated stud logic is tricky with makeBox defaults, simpler to make dedicated box
            s = Part.makeBox(STUD_DEPTH, STUD_WIDTH, stud_h)
            s.translate(FreeCAD.Vector(x_start, s_y, STUD_WIDTH))
            parts.append(s)
            
    # Add end stud if gap is large
    # (Simplified framing logic)
    
    return parts

def generate_frame(length, width, height, output_path):
    all_parts = []
    
    # Wall 1 (Bottom, along X)
    all_parts.extend(generate_wall(length, height, 0, 0, 0, True))
    
    # Wall 2 (Top, along X)
    all_parts.extend(generate_wall(length, height, 0, width - STUD_DEPTH, 0, True))
    
    # Wall 3 (Left, along Y) - fits between top/bottom walls? 
    # Usually side walls run full depth or inset. Let's inset them to fit between plates.
    inner_h = width - 2*STUD_DEPTH
    all_parts.extend(generate_wall(inner_h, height, 0, STUD_DEPTH, 90, False))
    
    # Wall 4 (Right, along Y)
    all_parts.extend(generate_wall(inner_h, height, length - STUD_WIDTH, STUD_DEPTH, 90, False))
    
    # Compound
    compound = Part.makeCompound(all_parts)
    
    # Write separate object for visualization
    # We will just write ONE huge mesh for framing because it's thousands of triangles
    # No need to separate walls/roof for this specific request unless asked.
    
    base_path = output_path.replace(".stl", "")
    mesh = Mesh.Mesh()
    mesh.addFacets(compound.tessellate(50))
    mesh.write(f"{base_path}_framing.stl")
    
    print(f"BIM_SUCCESS:{base_path}")

if __name__ == "__main__" or __name__ == "framing_generator":
    main()
else:
    # Fallback
    main()
