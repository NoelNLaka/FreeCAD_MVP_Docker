import sys
import os

# FreeCAD modules
try:
    import FreeCAD
    import Part
    import Mesh
except ImportError:
    print("Error: FreeCAD modules not found.")
    sys.exit(1)

def get_arg_value(args, flag, default):
    try:
        if flag in args:
            idx = args.index(flag)
            if idx + 1 < len(args):
                return args[idx + 1]
    except:
        pass
    return default

def main():
    print("Script Started")
    
    # Simple argument parsing
    # We just scan the whole sys.argv for our flags since named flags are unique enough
    args = sys.argv
    
    length = float(get_arg_value(args, "--length", 10000))
    width = float(get_arg_value(args, "--width", 8000))
    wall_height = float(get_arg_value(args, "--wall_height", 3000))
    roof_angle = float(get_arg_value(args, "--roof_angle", 30))
    
    output_path = get_arg_value(args, "--output", None)
    
    if not output_path:
        print("Error: --output is required")
        sys.exit(1)
        
    print(f"Params: L={length}, W={width}, H={wall_height}, Roof={roof_angle}")
    print(f"Output: {output_path}")
    
    try:
        generate_house(length, width, wall_height, roof_angle, output_path)
    except Exception as e:
        print(f"Error generating house: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

def generate_house(length, width, wall_height, roof_angle, output_path):
    doc = FreeCAD.newDocument("House")
    wall_thickness = 200
    
    # 1. Foundation
    # Overlap: make it slightly taller so it intersects with walls at Z=0
    # Height 305 instead of 300, translated -300 -> ends at Z=+5 (5mm overlap)
    foundation_height = 300
    overlap = 5
    foundation = Part.makeBox(length, width, foundation_height + overlap)
    foundation.translate(FreeCAD.Vector(0, 0, -foundation_height))
    
    # 2. Walls
    outer = Part.makeBox(length, width, wall_height)
    
    # Robust inner cut: extend slightly up and down to ensure clean through-cut
    # Start at Z = -1, Height = wall_height + 2
    inner = Part.makeBox(length - 2*wall_thickness, width - 2*wall_thickness, wall_height + 10)
    inner.translate(FreeCAD.Vector(wall_thickness, wall_thickness, -5)) # Start lower
    walls = outer.cut(inner)
    
    # 3. Door
    door_width = 1000
    door_height = 2100
    door_depth = wall_thickness + 100
    door = Part.makeBox(door_width, door_depth, door_height)
    door.translate(FreeCAD.Vector(length/2 - door_width/2, -50, 0))
    walls = walls.cut(door)
    
    # 4. Windows
    win_w, win_h, win_sill = 1200, 1000, 900
    
    # Left
    w1 = Part.makeBox(door_depth, win_w, win_h)
    w1.translate(FreeCAD.Vector(-50, width/2 - win_w/2, win_sill))
    walls = walls.cut(w1)
    
    # Right
    w2 = Part.makeBox(door_depth, win_w, win_h)
    w2.translate(FreeCAD.Vector(length - wall_thickness - 50, width/2 - win_w/2, win_sill))
    walls = walls.cut(w2)
    
    # 5. Roof
    # Create the profile in the YZ plane (spanning Width)
    # Extrude along X axis (Length)
    import math
    roof_overhang = 300
    roof_rise = (width / 2) * math.tan(math.radians(roof_angle))
    
    # Points for the triangular face (YZ plane)
    # We start at X=0 (minus overhang)
    start_x = -roof_overhang
    
    # Left Eave (Y=0 - overhang)
    p1 = FreeCAD.Vector(start_x, -roof_overhang, wall_height)
    # Peak (Y=width/2, Z=Top)
    p2 = FreeCAD.Vector(start_x, width/2, wall_height + roof_rise)
    # Right Eave (Y=width + overhang)
    p3 = FreeCAD.Vector(start_x, width + roof_overhang, wall_height)
    
    # Create Wire
    profile = Part.makePolygon([p1, p2, p3, p1])
    face = Part.Face(Part.Wire(profile))
    
    # Extrude along X axis (Length + 2*overhang)
    roof = face.extrude(FreeCAD.Vector(length + 2*roof_overhang, 0, 0))
    
    # No rotation needed! It aligns perfectly with the box.
    
    # 7. Export Separate Parts
    # We will append _foundation, _walls, _roof to the output filename
    base_path = output_path.replace(".stl", "")
    
    # Foundation
    mesh_found = Mesh.Mesh()
    mesh_found.addFacets(foundation.tessellate(50))
    mesh_found.write(f"{base_path}_foundation.stl")
    
    # Walls
    mesh_walls = Mesh.Mesh()
    mesh_walls.addFacets(walls.tessellate(50))
    mesh_walls.write(f"{base_path}_walls.stl")
    
    # Roof
    mesh_roof = Mesh.Mesh()
    mesh_roof.addFacets(roof.tessellate(50))
    mesh_roof.write(f"{base_path}_roof.stl")
    
    print(f"BIM_SUCCESS:{base_path}")

# FreeCAD runs scripts with their module name, not __main__
# So we call main() directly or check for module name if needed.
# Since this script is intended to be run as an entry point, we call main().
if __name__ == "__main__" or __name__ == "house_generator":
    main()
else:
    # Fallback for weird FreeCAD execution contexts
    main()
