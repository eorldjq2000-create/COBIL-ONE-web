from PIL import Image
import os

img_path = 'c:/Users/cs376/안티그래비티/MY-DB/public/logo.png'
out_path = 'c:/Users/cs376/안티그래비티/MY-DB/public/logo_transparent.png'
out_white_path = 'c:/Users/cs376/안티그래비티/MY-DB/public/logo_transparent_white.png'

try:
    img = Image.open(img_path)
    img = img.convert("RGBA")
    datas = img.getdata()
    
    new_data = []
    new_white_data = []
    for item in datas:
        # white background
        if item[0] > 230 and item[1] > 230 and item[2] > 230:
            new_data.append((255, 255, 255, 0))
            new_white_data.append((255, 255, 255, 0))
        else:
            new_data.append(item)
            
            # For the white text version, if it's very dark (like the blue text), make it white.
            # If it's the light blue arrow, keep it?
            # Light blue arrow is around R:40 G:150 B:220
            # Dark text is around R:20 G:30 B:90
            r, g, b, a = item
            brightness = (r + g + b) / 3
            if brightness < 100:  # Dark blue text
                new_white_data.append((255, 255, 255, a))
            else:
                new_white_data.append(item)
                
    img.putdata(new_data)
    img.save(out_path, "PNG")
    
    img.putdata(new_white_data)
    img.save(out_white_path, "PNG")
    
    print("Logos processed successfully.")
except Exception as e:
    print(f"Error: {e}")
