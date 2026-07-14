---
name: 3d-character-control
description: "Three.js and WebGL 3D character interaction best practices, smooth look-at target interpolation, contact shadows, and mesh optimization guidelines"
---

# 3D Character Control & Interaction Guidelines

This skill documents established pattern guidelines for integrating, rendering, and animating 3D character mascots in Three.js and WebGL within the workspace.

## 1. Smooth Mouse Look-At Mechanics (LERP/SLERP Tracking)
- **Do not snap** rotations directly to mouse coordinates. Always apply linear interpolation (LERP) or spherical linear interpolation (SLERP) to damp rotation updates for realistic muscle acceleration look.
- **Intermediary Target Pattern**:
  ```javascript
  const target = new THREE.Vector3();
  // Inside animate loop:
  target.x += (mouseX - target.x) * lerpFactor;
  target.y += (mouseY - target.y) * lerpFactor;
  character.lookAt(target);
  ```
- **Clamp Rotation Limits**: Ensure constraints on yaw and pitch so bones do not break by twisting past human thresholds (e.g. max 45 degrees pitch, 60 degrees yaw).

## 2. Volumetric Contact Shadows
- Avoid expensive raw `shadowMap` rendering for dynamic characters on flat surfaces when performance is key.
- Instead, place a flat `THREE.PlaneGeometry` right underneath the character feet mapping a soft blurred Gaussian radial texture (`transparent: true, opacity: 0.6`).
- Scale or adjust opacity dynamically based on the character height above the ground during jumps.

## 3. Asset Loading Safeguards
- Always verify file extension structures. Avoid non-alphanumeric directory names (like Korean characters `/개/`) which trigger URL encoding mismatches.
- Normalize bounding boxes automatically so any loaded OBJ/GLTF files scale cleanly to fit the viewport container:
  ```javascript
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  model.scale.setScalar(targetSize / maxDim);
  ```
