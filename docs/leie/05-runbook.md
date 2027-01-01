# LEIE: runbook

Start in Platform administration, Source Intelligence Centre.

| What you see | Likely cause | What to do |
|---|---|---|
| "The source monitor has stopped" | Worker, key or database problem | Open the Worker's `/health`, then its logs. Published documents are not affected. |
| Connector: "Access refused" | The site answered 401 or 403, or `robots.txt` forbids it | Do not work around it. Ask the institution, or add documents one by one if its terms allow. |
| Connector: "Having problems", nothing listed | The website was redesigned | Open the page, then update the connector's addresses in a migration. |
| Connector: "Could not be reached" | The site is down | Nothing. It is tried again with longer waits. |
| "Security certificate could not be verified" | The institution's website is set up wrongly | Tell the institution. Do not switch the check off. |
| A passage names a page but no question | The scan lost the printed question number | Open the original. The page number is still right. |
| Job stopped: damaged file | The file is broken at the source | Open the original link. Try again later. |
| Job stopped: reading failed | OCR could not read a scan | Look at the original. Reject it if it cannot be read. |
| Scanned documents never move on | The runner has not run | GitHub, Actions, "Official sources runner", run it. |
| Meaning search count stays behind | Workers AI is down or its key expired | Word search still works. The job is tried again. |
| Antivirus found something | Infected file | It is withdrawn automatically. Tell the institution. |

## Every day
Look at Overview. Check what is waiting in Verification. Review critical curriculum changes first.

## Before approving
Open the original. Compare title, grade, subject, year, paper and a few pages, especially equations and tables. For a memorandum, confirm its paper. For a new version, read the comparison.

## If something wrong was published
Open it, give a reason and choose Withdraw. It leaves search at once. The record stays.
