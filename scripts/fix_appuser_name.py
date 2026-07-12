import os

base_dir = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app"

files_to_fix = [
    os.path.join(base_dir, "production", "page.tsx"),
    os.path.join(base_dir, "approval", "page.tsx"),
    os.path.join(base_dir, "hr", "page.tsx")
]

for file_path in files_to_fix:
    if os.path.exists(file_path):
        with open(file_path, "r", encoding="utf-8") as f:
            content = f.read()
        
        # Replace appUser!.name with appUser!.user_name
        content = content.replace("appUser!.name", "appUser!.user_name")
        # Just in case there are some without non-null assertion
        content = content.replace("appUser?.name", "appUser?.user_name")
        
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(content)

print("Fixed AppUser name property errors")
