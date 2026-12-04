{{- define "rabbit-ui.name" -}}
{{- .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "rabbit-ui.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "rabbit-ui.selectorLabels" -}}
app.kubernetes.io/name: {{ include "rabbit-ui.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "rabbit-ui.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{ include "rabbit-ui.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{- define "rabbit-ui.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "rabbit-ui.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "rabbit-ui.configMapName" -}}
{{- default (include "rabbit-ui.fullname" .) .Values.existingConfigMap -}}
{{- end -}}

{{/*
The config file: the user's `config` with the address the container must listen on and, when
`kubernetesDiscovery` is on, discovery in the namespaces the chart grants access to.
*/}}
{{- define "rabbit-ui.config" -}}
{{- $config := mustMergeOverwrite (deepCopy .Values.config) (dict "server" (dict "host" "0.0.0.0" "port" 15680)) -}}
{{- if .Values.kubernetesDiscovery.enabled -}}
{{- $discovery := dict "enabled" true "namespaces" .Values.kubernetesDiscovery.namespaces -}}
{{- $config = mustMergeOverwrite $config (dict "kubernetes" (dict "discovery" $discovery)) -}}
{{- end -}}
{{- toYaml $config -}}
{{- end -}}

{{/* The service account token is mounted only when rabbit-ui calls the Kubernetes API. */}}
{{- define "rabbit-ui.automountToken" -}}
{{- or .Values.serviceAccount.automountToken .Values.kubernetesDiscovery.enabled -}}
{{- end -}}
