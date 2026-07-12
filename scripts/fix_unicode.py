import re
import codecs

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\production\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Replace \uXXXX with actual characters
def replace_unicode(match):
    hex_val = match.group(1)
    return chr(int(hex_val, 16))

new_content = re.sub(r'\\u([0-9a-fA-F]{4})', replace_unicode, content)

# But wait, looking at the screen, it was rendered as #uc0c1!
# Wait, did it get saved as #uc0c1 somewhere?
# No, powershell showed \uc0c1, so it is \u. Next.js might be replacing \ with # for some reason in the client, or maybe the screenshot font shows \ as # (which is common in Korean Windows fonts like 굴림 where \ is ₩, but # is different). Wait, in the screenshot it is clearly `#` not `₩`. 
# Regardless, we need to replace \uXXXX with standard Korean.

if new_content != content:
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(new_content)
    print("Fixed unicode escapes in production/page.tsx")
else:
    print("No changes made.")
