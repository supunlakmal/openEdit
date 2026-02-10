# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**FlexGantt (Constructor X)** is a dependency-aware, client-side Gantt chart planner. It's part of the "Hash Ecosystem" - a suite of privacy-first, serverless applications that run entirely in the browser with no backend.

The app allows users to:
- Create, edit, and delete tasks with visual timeline bars
- Drag tasks horizontally to adjust start dates
- Define task dependencies that automatically propagate schedule changes (the "ripple effect")
- Visualize the critical path (tasks that directly impact project completion)
- Switch between Day, Week, and Month zoom levels
- Store all data in localStorage for offline-first functionality

## Architecture

### Single-File Application
- **File:** `index.html` (~1050 lines)
- All HTML, CSS, and JavaScript in one file
- No build process, bundlers, or npm dependencies
- Uses CDN-delivered libraries (Tailwind CSS, Lucide icons)

### Data Model
Tasks are stored as a JSON array in `localStorage` under the key `gantt_tasks`:

```javascript
{
  id: number,           // Unique identifier
  name: string,         // Task name
  start: number,        // Start day offset from PROJECT_START_DATE
  duration: number,     // Duration in days
  color: string,        // Tailwind color class (e.g., 'bg-indigo-500')
  deps: number[]        // Array of task IDs this task depends on
}
```

### Core Systems

**1. Coordinate System**
- `PROJECT_START_DATE`: Anchored to the first day of current month/year
- `start`: Day offset from PROJECT_START_DATE (not absolute dates)
- `dayWidth`: Pixels per day, varies by zoom level (Day: 80px, Week: 20px, Month: 5px)
- Task bar positioning: `left = start * dayWidth`, `width = duration * dayWidth`

**2. Dependency Engine (The "Ripple Effect")**
- Function: `moveDependents(parentId, delta)` at line 1015
- Recursive algorithm: when a task moves, all dependent tasks shift by the same delta
- Prevents dependent tasks from starting before their prerequisites finish

**3. Critical Path Algorithm**
- Function: `getCriticalTaskIds()` at line 793
- Implements the Critical Path Method (CPM):
  - Forward pass: Calculate early start/finish based on current schedule
  - Backward pass: Calculate late start/finish from project end
  - Tasks with zero float (LS - ES = 0) are on the critical path
- Critical tasks get visual highlight with pulsing animation

**4. Zoom System**
- Three levels: Day (80px/day), Week (20px/7 days), Month (5px/30 days)
- Configuration: `ZOOM_SETTINGS` object at line 452
- Changing zoom recalculates all bar positions and timeline headers

## Key Functions

### Rendering
- `render()` (line 505): Main render loop, updates both sidebar labels and task bars
- `renderDependencies()` (line 619): Draws SVG curved lines between dependent tasks
- `initTimeline()` (line 1026): Generates the date header row based on current zoom

### Date Handling
- `addDays(date, days)` (line 419): Add days to a date
- `getOffsetDays(date)` (line 425): Convert absolute date to day offset
- `formatDateForInput(date)` (line 437): Format date for HTML date input (YYYY-MM-DD)
- `parseDateFromInput(dateString)` (line 445): Parse YYYY-MM-DD as local date

### Task Management
- `addTask()` (line 919): Open modal for new task
- `editTask(task)` (line 937): Open modal to edit existing task
- `deleteTask(id)` (line 964): Delete task after confirmation
- Form submission handler (line 982): Save task changes to data model

### Interaction
- `startDrag(e, task, currentDayWidth)` (line 883): Handle drag interaction with mouse events
- `moveDependents(parentId, delta)` (line 1015): Propagate schedule changes to dependent tasks

### UI State
- `toggleCriticalPath()` (line 758): Show/hide critical path highlighting
- `setZoom(level)` (line 485): Switch between Day/Week/Month views
- `toggleTheme()` (line 772): Switch between light and dark mode
- `updateTodayLine()` (line 598): Position the "Today" indicator line

## Development Patterns

### Modifying Task Rendering
When changing how task bars appear:
1. Find the bar creation logic in `render()` around line 541-589
2. Bar styles adapt to zoom level (smaller padding and no avatars in Month view)
3. Always preserve the critical path class logic (line 543-544)

### Adding New Task Properties
To add fields to tasks:
1. Update the data model structure (see existing tasks at line 409)
2. Add form fields in the modal (lines 311-403)
3. Update form submission handler (line 982) to save the new field
4. Modify `render()` to display the new property

### Working with Dependencies
- Dependencies are stored as arrays of task IDs in `task.deps`
- The modal input at line 344 accepts comma-separated IDs (e.g., "1, 2")
- SVG dependency lines use cubic Bezier curves for smooth connections
- The algorithm handles edge cases where dependent tasks are close or overlapping

### Zoom Level Development
Each zoom level has:
- `dayWidth`: Pixel width per day
- `step`: Number of days per grid column
- `label`: Function to format the column header

Always use the exact `dayWidth` from `ZOOM_SETTINGS[currentZoom]` - don't cache it globally as it changes when zooming.

## Common Tasks

### Testing the Application
Open `index.html` directly in a browser - no server needed. All dependencies are loaded from CDN.

### Debugging Rendering Issues
1. Check browser console for errors
2. Inspect `tasks` array in localStorage: `localStorage.getItem('gantt_tasks')`
3. Verify dayWidth calculation matches current zoom: `ZOOM_SETTINGS[currentZoom].dayWidth`
4. Use browser DevTools to inspect task bar positioning (left, width, top styles)

### Clearing Data
The "Clear" button (line 207) removes all tasks and resets the baseline. Users must confirm before deletion.

### Adding New Features
Since this is a single-file app:
1. Add UI elements in the HTML structure (lines 125-404)
2. Add CSS in the `<style>` tag (lines 33-122)
3. Add JavaScript logic in the `<script>` tag (lines 407-1055)
4. Use Tailwind utility classes for styling
5. Call `lucide.createIcons()` after DOM updates to render icons

## Important Constraints

- **No Server Required**: Everything runs client-side
- **localStorage Limits**: ~5-10MB typically, consider data size for large projects
- **Date Handling**: Uses local timezone, no UTC conversions needed
- **Browser Compatibility**: Modern browsers only (ES6+, CSS Grid, localStorage)
- **Drag Performance**: Uses direct DOM manipulation for 60fps updates during drag
- **Theme Support**: Dark mode controlled via `document.documentElement.classList` and Tailwind's `dark:` variants

## Design Philosophy

This app follows the "Hash Ecosystem" principles:
- **Privacy-first**: No data leaves the browser
- **Serverless**: No backend, no API calls
- **URL-based**: Could be extended to store state in URL hash (like other Hash apps)
- **Instant utility**: No sign-up, no configuration, immediate productivity
- **Professional aesthetics**: SaaS-grade UI with glass morphism and smooth animations