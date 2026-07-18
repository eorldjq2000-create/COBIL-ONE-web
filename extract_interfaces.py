import os

src_dir = 'src'
for root, dirs, files in os.walk(src_dir):
    for file in files:
        if file.endswith('.ts') or file.endswith('.tsx'):
            path = os.path.join(root, file)
            with open(path, 'r', encoding='utf-8') as f:
                lines = f.readlines()
                in_interface = False
                interface_lines = []
                for line in lines:
                    if 'interface ' in line and '{' in line and not in_interface:
                        if 'Props' in line or 'Window' in line or 'Context' in line:
                            continue
                        in_interface = True
                        interface_lines.append(f'// File: {path}\n')
                    
                    if in_interface:
                        interface_lines.append(line)
                        if line.strip() == '}':
                            in_interface = False
                            interface_lines.append('\n')
                
                if interface_lines:
                    print(''.join(interface_lines))
