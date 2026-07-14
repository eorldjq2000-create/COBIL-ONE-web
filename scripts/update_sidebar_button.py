import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Make sure folder button is in the UI
if "setIsCreateFolderModalOpen(true)" not in content:
    # Find the place where the "Plus" button for lists is.
    # We will just replace <Plus className="w-4 h-4" /> with the folder button AND the plus button
    content = content.replace(
        '<Plus className="w-4 h-4" />\n                      </button>',
        """<Plus className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => setIsCreateFolderModalOpen(true)}
                        className="absolute right-12 p-1.5 rounded-lg bg-white dark:bg-neutral-800 shadow-sm border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                        title="새 폴더 만들기"
                      >
                        <FolderPlus className="w-4 h-4" />
                      </button>"""
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Added FolderPlus button.")
