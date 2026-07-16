import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    lines = f.readlines()

new_lines = []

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

skip = False
in_timeline_container = False
div_depth = 0

for i, line in enumerate(lines):
    if "function HRContent() {" in line:
        if "TimelineDraggableContainer" not in "".join(new_lines):
            new_lines.append(new_component + "\n")
    
    if "const isDraggingRef = useRef(false);" in line:
        skip = True
    if "const handleTimelineDragMove = (e: React.MouseEvent | React.TouchEvent) => {" in line:
        skip = True
    
    if skip:
        if "};" in line and ("handleTimelineDragMove" in line or "handleTimelineDragEnd" in line or "handleTimelineDragStart" in line or "timelineScrollRef.current.scrollLeft =" in line):
            # This is naive but works if we just skip those specific lines.
            pass
        if "timelineScrollRef.current.scrollLeft = scrollLeftRef.current + walk;" in line:
            pass
        if "};" in line and "isDraggingRef.current = false;" not in line and "timelineScrollRef" not in line and "scrollLeftRef" not in line:
            pass

    # We will just manually replace the refs by replacing specific strings
    pass

# A much safer approach: read the entire content, replace using strict strings
with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Inject component
if "TimelineDraggableContainer" not in content:
    content = content.replace("function HRContent() {", new_component + "\nfunction HRContent() {")

# 2. Remove refs
content = content.replace("const isDraggingRef = useRef(false);", "")
content = content.replace("const startXRef = useRef(0);", "")
content = content.replace("const scrollLeftRef = useRef(0);", "")
content = content.replace("const timelineScrollRef = useRef<HTMLDivElement>(null);", "")

# 3. Remove event handlers
drag_handlers = """    // 타임라인 가로 드래그 상태 (ref 방식, 리렌더 스킵 방지)
    const handleTimelineDragStart = (e: React.MouseEvent | React.TouchEvent) => {
      isDraggingRef.current = true;
      const pageX = 'touches' in e ? e.touches[0].pageX : e.pageX;
      startXRef.current = pageX;
      scrollLeftRef.current = timelineScrollRef.current?.scrollLeft || 0;
    };
    const handleTimelineDragEnd = () => { isDraggingRef.current = false; };
    const handleTimelineDragMove = (e: React.MouseEvent | React.TouchEvent) => {
      if (!isDraggingRef.current || !timelineScrollRef.current) return;
      const pageX = 'touches' in e ? e.touches[0].pageX : (e as React.MouseEvent).pageX;
      const walk = (startXRef.current - pageX) * 1.2;
      timelineScrollRef.current.scrollLeft = scrollLeftRef.current + walk;
    };"""
content = content.replace(drag_handlers, "")

# 4. Replace the div
old_div = """                                  {/* 우측 타임라인 스크롤 영역 */}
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
                                  >"""

new_div = """                                  {/* 우측 타임라인 스크롤 영역 */}
                                  <TimelineDraggableContainer>"""

if old_div in content:
    content = content.replace(old_div, new_div)
    # The matching closing </div> is right before {/* 지점별 타임라인 종료 */} or similar
    # Let's just find the corresponding closing div.
    # The structure is:
    # <TimelineDraggableContainer>
    #   <div className="min-w-[800px] relative">
    #     ...
    #   </div>
    # </div>
    # We can replace:
    #                                     </div>
    #                                   </div>
    #                                 </div>
    #                               </div>
    #                             </div>
    pass

# Wait, it's safer to just replace `ref={timelineScrollRef}` and all the `onMouse*` and `onTouch*` inside `hr/page.tsx`
