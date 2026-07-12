import re
import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Add TimelineDraggableContainer at the top
new_component = """
function TimelineDraggableContainer({ children }: { children: React.ReactNode }) {
  const isDraggingRef = React.useRef(false);
  const startXRef = React.useRef(0);
  const scrollLeftRef = React.useRef(0);
  const timelineScrollRef = React.useRef<HTMLDivElement>(null);

  const handleTimelineDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    isDraggingRef.current = true;
    const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
    startXRef.current = pageX;
    scrollLeftRef.current = timelineScrollRef.current?.scrollLeft || 0;
  };
  const handleTimelineDragEnd = () => { isDraggingRef.current = false; };
  const handleTimelineDragMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDraggingRef.current || !timelineScrollRef.current) return;
    const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
    const walk = (startXRef.current - pageX) * 1.2;
    timelineScrollRef.current.scrollLeft = scrollLeftRef.current + walk;
  };

  return (
    <div
      ref={timelineScrollRef}
      className="flex-1 overflow-x-auto select-none cursor-grab active:cursor-grabbing"
      onMouseDown={handleTimelineDragStart}
      onMouseLeave={handleTimelineDragEnd}
      onMouseUp={handleTimelineDragEnd}
      onMouseMove={handleTimelineDragMove}
      onTouchStart={handleTimelineDragStart}
      onTouchEnd={handleTimelineDragEnd}
      onTouchCancel={handleTimelineDragEnd}
      onTouchMove={handleTimelineDragMove}
    >
      {children}
    </div>
  );
}
"""

if "function TimelineDraggableContainer" not in content:
    content = content.replace("function HRContent() {", new_component + "\nfunction HRContent() {")

# 2. Remove the old shared refs and functions inside HRContent
content = re.sub(r"// 타임라인 가로 드래그 상태 \(ref 방식, 리렌더 스킵 방지\).*?const handleTimelineDragMove = \(e: React.MouseEvent \| React.TouchEvent\) => \{.*?\};\n", "", content, flags=re.DOTALL)
content = re.sub(r"const isDraggingRef = useRef\(false\);\s*const startXRef = useRef\(0\);\s*const scrollLeftRef = useRef\(0\);\s*const timelineScrollRef = useRef<HTMLDivElement>\(null\);\s*", "", content)


# 3. Replace the div with TimelineDraggableContainer
old_div_regex = r"<div\s+ref=\{timelineScrollRef\}\s+className=\"flex-1 overflow-x-auto select-none cursor-grab active:cursor-grabbing\"\s+onMouseDown=\{handleTimelineDragStart\}\s+onMouseLeave=\{handleTimelineDragEnd\}\s+onMouseUp=\{handleTimelineDragEnd\}\s+onMouseMove=\{handleTimelineDragMove\}\s+onTouchStart=\{handleTimelineDragStart\}\s+onTouchEnd=\{handleTimelineDragEnd\}\s+onTouchCancel=\{handleTimelineDragEnd\}\s+onTouchMove=\{handleTimelineDragMove\}\s*>"

# We need to replace the closing </div> as well. Since there's only one div like this per branch, we can find it.
# Actually, the content inside is:
# <div className="min-w-[800px] relative"> ... </div>
# So we can replace the opening tag and then find the corresponding closing tag. 
# In hr/page.tsx, the structure is:
# <!-- 우측 타임라인 스크롤 영역 -->
# <div ref={...} ...>
#   <div className="min-w-[800px] relative">
#     ...
#   </div>
# </div>

# Let's replace the opening tag first
content = re.sub(old_div_regex, "<TimelineDraggableContainer>", content)

# To replace the closing tag, we look for:
#                                         </div>
#                                     </div>
# Which is the end of the min-w-[800px] div and then the timeline container div.
# We can just replace the old div with a known structure if we find it.

# Alternative: just replace the whole file using a simpler python script that parses line by line
