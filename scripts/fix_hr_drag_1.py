import os
import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Define the new component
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

# Remove the old shared refs
content = re.sub(r"// 타임라인 가로 드래그 상태.*?\n\s*const handleTimelineDragMove = [^\n]*\n\s*};\n", "", content, flags=re.DOTALL)
# Also remove the specific lines if they didn't match the regex perfectly
content = re.sub(r"const isDraggingRef = useRef\(false\);\n\s*const startXRef = useRef\(0\);\n\s*const scrollLeftRef = useRef\(0\);\n\s*const timelineScrollRef = useRef<HTMLDivElement>\(null\);", "", content)
content = re.sub(r"const handleTimelineDragStart = \(e: React.MouseEvent \| React.TouchEvent\) => \{.*?\};\n\s*const handleTimelineDragEnd = \(\) => \{.*?\};\n\s*const handleTimelineDragMove = \(e: React.MouseEvent \| React.TouchEvent\) => \{.*?\};", "", content, flags=re.DOTALL)

# Replace the div with TimelineDraggableContainer
old_div_start = """                                    <div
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
                                    >"""
old_div_start_2 = """<div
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
                                    >"""

# Using regex to replace the div start and end
# The end of the div is </div> right after the timeline renders
# Instead of regex for the whole block, let's just replace the exact string
new_div_start = "                                    <TimelineDraggableContainer>"
content = content.replace(old_div_start, new_div_start)

# We need to replace the corresponding </div> with </TimelineDraggableContainer>
# This is tricky without a full parser, let's use regex that matches from <TimelineDraggableContainer> to the next </div> that corresponds to it.
# Actually, the block inside the div is:
# <div className="min-w-[800px] relative"> ... </div>
# Let's find:
#                                     >
#                                       <div className="min-w-[800px] relative">
#                                       ...
#                                       </div>
#                                     </div>
# We can just replace the old_div_start and then replace the matching </div>.
# Wait, let's just use Python to find the old string and replace the exact matches.
