"""Geometry utilities for optional, offline mesh generation."""

from pathlib import Path
import struct

import numpy as np
from manifold3d import Manifold, Mesh

DOCS = Path(__file__).resolve().parents[1] / "docs"


def blank(name):
    """Use the original triangulated Deck2000 blank with its minimum at zero."""
    lines = (DOCS / "parts" / (name + ".obj")).read_text().splitlines()
    points = np.array([s.split()[1:] for s in lines if s.startswith("v ")], dtype=float)
    faces = np.array([s.split()[1:] for s in lines if s.startswith("f ")], dtype=np.uint32)
    return Manifold(Mesh((points - points.min(axis=0)).astype(np.float32), faces - 1))


def save_obj(path, solid, description):
    if solid.is_empty() or len(solid.decompose()) != 1:
        raise ValueError(f"Invalid mesh {path}: {solid.status()}")
    mesh = solid.to_mesh()
    with path.open("w", newline="\n") as obj:
        print("#", description, file=obj)
        for x, y, z in mesh.vert_properties:
            print(f"v {x:.6f} {y:.6f} {z:.6f}", file=obj)
        for a, b, c in mesh.tri_verts + 1:
            print(f"f {a} {b} {c}", file=obj)


def save_stl(path, part, label):
    mesh = part.to_mesh()
    triangles = mesh.vert_properties[mesh.tri_verts, :3]
    normal = np.cross(triangles[:,1]-triangles[:,0], triangles[:,2]-triangles[:,0])
    normal /= np.linalg.norm(normal, axis=1)[:,None]
    with path.open('wb') as stream:
        stream.write(struct.pack('<80sI', label.encode('ascii'), len(triangles)))
        for n, vertices in zip(normal, triangles):
            stream.write(struct.pack('<12fH', *n, *vertices.flat, 0))
