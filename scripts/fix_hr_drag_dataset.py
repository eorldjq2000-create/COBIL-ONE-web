import re
import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Remove old refs
content = re.sub(r"\s*const isDraggingRef = useRef\(false\);", "", content)
content = re.sub(r"\s*const startXRef = useRef\(0\);", "", content)
content = re.sub(r"\s*const scrollLeftRef = useRef\(0\);", "", content)
content = re.sub(r"\s*const timelineScrollRef = useRef<HTMLDivElement>\(null\);", "", content)

# 2. Replace old handlers
old_handlers_regex = r"const handleTimelineDragStart = \(e: React.MouseEvent \| React.TouchEvent\) => \{.*?const handleTimelineDragMove = \(e: React.MouseEvent \| React.TouchEvent\) => \{[^\}]*\};"

new_handlers = """const handleTimelineDragStart = (e: React.MouseEvent | React.TouchEvent) => {
      const target = e.currentTarget as HTMLDivElement;
      target.dataset.isDragging = 'true';
      const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
      target.dataset.startX = pageX.toString();
      target.dataset.scrollLeft = target.scrollLeft.toString();
    };
    const handleTimelineDragEnd = (e: React.MouseEvent | React.TouchEvent) => { 
      const target = e.currentTarget as HTMLDivElement;
      target.dataset.isDragging = 'false'; 
    };
    const handleTimelineDragMove = (e: React.MouseEvent | React.TouchEvent) => {
      const target = e.currentTarget as HTMLDivElement;
      if (target.dataset.isDragging !== 'true') return;
      const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
      const startX = parseFloat(target.dataset.startX || '0');
      const scrollLeft = parseFloat(target.dataset.scrollLeft || '0');
      const walk = (startX - pageX) * 1.2;
      target.scrollLeft = scrollLeft + walk;
    };"""

content = re.sub(old_handlers_regex, new_handlers, content, flags=re.DOTALL)

# 3. Remove ref={timelineScrollRef}
content = content.replace("ref={timelineScrollRef}", "")

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed dragging using dataset")
