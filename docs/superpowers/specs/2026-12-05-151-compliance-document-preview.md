# Compliance document preview

Issue #151 implements AC-12.2 through AC-12.4. The vehicle Compliance tab shows **View document** and **Download** on each registration and insurance period, including voided periods. The preview dialog identifies the file by name and keeps users on the vehicle profile.

JPG and PNG previews use the protected image route. PDF.js renders PDFs in the browser using bytes fetched from the protected original-file route. Page controls stay inside the dialog. The separate download link uses the same original-file route as a browser navigation, so it retains the attachment filename. The existing owning-record access checks apply to every request.
