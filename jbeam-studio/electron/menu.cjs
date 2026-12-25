const { Menu, app, shell, dialog } = require('electron');

function buildApplicationMenu(win, resolveIcon) {
  try {
    const template = [
      {
        label: 'File',
        submenu: [
          {
            label: 'New JBeam File',
            accelerator: 'CmdOrCtrl+N',
            click: () => {
              if (win) win.webContents.send('menu-new-file');
            }
          },
          {
            label: 'New Vehicle Project...',
            accelerator: 'CmdOrCtrl+Shift+N',
            click: () => {
              if (win) win.webContents.send('menu-new-vehicle');
            }
          },
          {
            label: 'Open File...',
            accelerator: 'CmdOrCtrl+O',
            click: () => {
              if (win) win.webContents.send('menu-open-file');
            }
          },
          {
            label: 'Open Folder...',
            accelerator: 'CmdOrCtrl+Shift+O',
            click: () => {
              if (win) win.webContents.send('menu-open-folder');
            }
          },
          {
            label: 'Close Folder',
            click: () => {
              if (win) win.webContents.send('menu-close-folder');
            }
          },
          { type: 'separator' },
          {
            label: 'Load Visual Mesh (.dae)...',
            accelerator: 'CmdOrCtrl+M',
            click: () => {
              if (win) win.webContents.send('menu-load-dae');
            }
          },
          {
            label: 'Unload Visual Mesh',
            click: () => {
              if (win) win.webContents.send('menu-unload-dae');
            }
          },
          { type: 'separator' },
          {
            label: 'Save',
            accelerator: 'CmdOrCtrl+S',
            click: () => {
              if (win) win.webContents.send('menu-save');
            }
          },
          {
            label: 'Save As...',
            accelerator: 'CmdOrCtrl+Shift+S',
            click: () => {
              if (win) win.webContents.send('menu-save-as');
            }
          },
          { type: 'separator' },
          {
            label: 'Exit',
            accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Alt+F4',
            role: 'quit'
          }
        ]
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' }
        ]
      },
      {
        label: 'View',
        submenu: [
          {
            label: 'Toggle Code & Files (Left Sidebar)',
            accelerator: 'CmdOrCtrl+B',
            click: () => {
              if (win) win.webContents.send('menu-toggle-left-sidebar');
            }
          },
          {
            label: 'Toggle Problems Panel',
            accelerator: 'CmdOrCtrl+`',
            click: () => {
              if (win) win.webContents.send('menu-toggle-bottom-panel');
            }
          },
          {
            label: 'Toggle Inspector (Right Sidebar)',
            accelerator: 'CmdOrCtrl+J',
            click: () => {
              if (win) win.webContents.send('menu-toggle-right-sidebar');
            }
          },
          { type: 'separator' },
          {
            label: '3D View: Part Only',
            click: () => {
              if (win) win.webContents.send('menu-set-viewport-source', 'activeDocument');
            }
          },
          {
            label: '3D View: Full Assembly',
            click: () => {
              if (win) win.webContents.send('menu-set-viewport-source', 'assembly');
            }
          },
          { type: 'separator' },
          { role: 'reload', accelerator: 'F5' },
          ...(!app.isPackaged ? [{ role: 'toggleDevTools', accelerator: 'F12' }] : [])
        ]
      },
      {
        label: 'Help',
        submenu: [
          {
            label: 'BeamNG Modding Documentation',
            click: () => {
              shell.openExternal('https://documentation.beamng.com/modding/vehicle/sections/');
            }
          },
          {
            label: 'About JBeam.editor',
            click: () => {
              const ver = typeof app.getVersion === 'function' ? app.getVersion() : '0.6.0';
              dialog.showMessageBox(win, {
                type: 'info',
                title: 'About JBeam.editor',
                message: `JBeam.editor Beta — Early Development (v${ver})`,
                detail: [
                  'Independently developed, open-source BeamNG JBeam modding editor.',
                  'Copyright (c) 2026 Jagadeeswaran A (JagaTheGhost)',
                  'License: MIT License',
                  'Contact: jbeameditor.contact@gmail.com',
                  '',
                  'Notice: JBeam.editor is in early development (beta). Keep independent backups of your projects and important files.'
                ].join('\n'),
                icon: resolveIcon('logo.ico') || resolveIcon('logo.png')
              });
            }
          }
        ]
      }
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);
  } catch (err) {
    console.error('[JBeam.editor] Failed to build application menu:', err);
  }
}

module.exports = { buildApplicationMenu };
